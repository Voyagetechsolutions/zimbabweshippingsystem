-- Booking methods are payment channels. The invoice total determines timing.
update public.app_configuration c
set value = jsonb_set(c.value, '{methods}', coalesce((
  select jsonb_agg(method order by position)
  from jsonb_array_elements(c.value->'methods') with ordinality x(method, position)
  where method->>'id' <> 'pay_on_arrival'
), '[]'::jsonb))
where c.key = 'payment_methods' and jsonb_typeof(c.value->'methods') = 'array';

create or replace function public.collection_payment_terms(p_total numeric, p_method text, p_currency text)
returns jsonb language sql immutable set search_path = '' as $$
  with terms as (
    select case
      when lower(regexp_replace(coalesce(p_method,''),'[^A-Za-z]','','g')) = 'payonarrival' then p_total >= 1000
      else p_total > 1000 and upper(coalesce(p_currency,'')) in ('GBP','EUR')
    end as split
  )
  select jsonb_build_object(
    'amountDueNow',0,
    'amountDueOnCollection',case when split then round(p_total/2,2) else p_total end,
    'amountDueWithin30Days',case when split then p_total-round(p_total/2,2) else 0 end,
    'summary',case when split then '50% on collection; balance within 30 days of collection.' else 'Full payment on collection.' end,
    'currency',p_currency
  ) from terms;
$$;

CREATE OR REPLACE FUNCTION public.create_customer_booking(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_result jsonb; v_ship public.shipments%rowtype; v_invoice jsonb; v_lines jsonb; v_terms jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in to book a shipment'; end if;
  if nullif(p->>'scheduleId','') is not null and not exists(select 1 from public.route_collection_dates d
    where d.schedule_id=(p->>'scheduleId')::uuid and d.pickup_on=public.parse_schedule_date(p->>'collectionDate')
      and d.published and d.deleted_at is null and d.pickup_on>=current_date) then raise exception 'Choose a published upcoming collection date'; end if;
  if lower(regexp_replace(coalesce(p->>'paymentMethod',''),'[^A-Za-z]','','g'))='payonarrival' then
    p := p || '{"paymentMethod":"Bank Transfer"}'::jsonb;
  end if;
  v_result := public.create_customer_booking_before_oct7(p);
  select * into v_ship from public.shipments where id=(v_result->>'id')::uuid for update;
  v_invoice := coalesce(v_ship.metadata->'invoice','{}');
  v_lines := public.reprice_booking_items(p,v_invoice->'items');
  v_invoice := v_invoice || jsonb_build_object('items',v_lines);
  v_terms := public.collection_payment_terms(public.invoice_total(v_invoice),p->>'paymentMethod',v_invoice->>'currency');
  v_invoice := v_invoice || jsonb_build_object('paymentTerms',v_terms->>'summary');
  update public.shipments set metadata = metadata || jsonb_build_object('bookingDraft',p,'invoice',v_invoice,'purchasedDrums',public.normalize_drum_purchases(p->'purchaseDrums'),
    'pricing',coalesce(metadata->'pricing','{}') || jsonb_build_object('estimatedTotal',public.invoice_total(v_invoice),'paymentTerms',v_terms)) where id=v_ship.id;
  return v_result || jsonb_build_object('estimatedTotal',public.invoice_total(v_invoice),'invoice',v_invoice);
end $function$;
CREATE OR REPLACE FUNCTION public.create_public_booking(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_meta jsonb:=coalesce(p->'metadata','{}'); v_draft jsonb; v_invoice jsonb; v_lines jsonb; v_total numeric; v_currency text; v_terms jsonb; v_result jsonb;
begin
  v_meta := v_meta || '{"source":"website_booking"}'::jsonb;
  if lower(regexp_replace(coalesce(p->>'paymentMethod',''),'[^A-Za-z]','','g'))='payonarrival' then
    p := p || '{"paymentMethod":"standard"}'::jsonb;
    v_meta := jsonb_set(v_meta,'{pricing}',coalesce(v_meta->'pricing','{}') || '{"paymentMethod":"standard","payOnArrivalPremium":0}'::jsonb,true);
    p := p || jsonb_build_object('paymentInfo',coalesce(p->'paymentInfo','{}') || '{"paymentMethod":"standard"}'::jsonb);
  end if;
  v_currency:=case when v_meta->'sender'->>'country' ilike '%ireland%' then 'EUR' else 'GBP' end;
  v_draft:=jsonb_build_object('country',case when v_currency='EUR' then 'Ireland' else 'United Kingdom' end,
    'items',jsonb_build_object('plastic_drum',coalesce((v_meta->'items'->'drums'->>'quantity')::integer,0),'trunk',coalesce((v_meta->'items'->'trunks'->>'quantity')::integer,0)),
    'sealsRequested',coalesce((v_meta->'items'->'addOns'->>'metalSealQuantity')::integer,0),'purchaseDrums',v_meta->'items'->'purchasedDrums',
    'deliveryMethod',coalesce(v_meta->'recipient'->>'deliveryMethod','self_collection'),
    'additionalDeliveryCount',jsonb_array_length(coalesce(v_meta->'recipient'->'additionalAddresses','[]')),
    'goodsDescription',coalesce(v_meta->'shipmentDetails'->>'description',v_meta->'items'->'drums'->>'description',''),
    'paymentMethod',p->>'paymentMethod');
  v_lines:=public.reprice_booking_items(v_draft,'[]');
  v_invoice:=jsonb_build_object('items',v_lines,'currency',v_currency,'discount',0,'taxRate',0,'payments','[]'::jsonb);
  v_total:=public.invoice_total(v_invoice);
  v_terms:=public.collection_payment_terms(v_total,p->>'paymentMethod',v_currency);
  if nullif(p->>'collectionScheduleId','') is not null and not exists(select 1 from public.route_collection_dates d
    where d.schedule_id=(p->>'collectionScheduleId')::uuid and d.pickup_on=public.parse_schedule_date(v_meta->'collection'->>'date')
      and d.published and d.deleted_at is null and d.pickup_on>=current_date) then raise exception 'Choose a published upcoming collection date'; end if;
  v_meta:=v_meta||jsonb_build_object('bookingDraft',v_draft,'invoice',v_invoice||jsonb_build_object('paymentTerms',v_terms->>'summary'),
    'pricing',coalesce(v_meta->'pricing','{}')||v_terms||jsonb_build_object('baseAmount',v_total,'finalAmount',v_total,'estimatedTotal',v_total,'currency',v_currency,'paymentTermsSummary',v_terms->>'summary'));
  p:=p||jsonb_build_object('metadata',v_meta,'amount',v_total,'currency',v_currency,
    'paymentInfo',coalesce(p->'paymentInfo','{}')||v_terms||jsonb_build_object('baseAmount',v_total,'finalAmount',v_total));
  v_result:=public.create_public_booking_before_oct7(p);
  -- Booking creates an estimate. Staff issue the invoice after checking the goods.
  update public.shipments set metadata=jsonb_set(metadata,'{invoice}',(metadata->'invoice')-'invoiceNumber'-'issueDate'-'dueDate',true)
    where id=(v_result->>'shipmentId')::uuid;
  return v_result;
end $function$;

create or replace function private.notify_staff_customer_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_type text;
  v_title text;
  v_message text;
begin
  if tg_table_name = 'shipments' then
    if coalesce(new.metadata->>'source','') not in ('customer_app','website_booking','website_ai_chat')
      and (new.user_id is null or new.user_id is distinct from auth.uid() or public.is_staff_member()) then
      return new;
    end if;
    v_type := 'new_booking';
    v_title := 'New customer booking';
    v_message := 'Booking ' || coalesce(new.customer_reference,new.tracking_number,'') || ' is ready to review.';
  elsif tg_table_name = 'customer_requests' then
    -- Zimmy also creates a request as part of a booking already reported above.
    if new.shipment_id is not null and lower(new.request_type) = 'ai booking' then return new; end if;
    v_type := 'customer_enquiry';
    v_title := 'New customer enquiry';
    v_message := coalesce(nullif(left(new.message, 180),''),new.request_type);
  else
    v_type := 'support_enquiry';
    v_title := 'New support enquiry';
    v_message := left(new.subject, 180);
  end if;

  insert into public.notifications(user_id,title,message,type,related_id,is_read)
  select p.id,v_title,coalesce(v_message,'Open the enquiry to read it.'),v_type,new.id,false
  from public.profiles p
  where coalesce(p.staff_active,true) and (p.is_admin or lower(p.role) = 'admin');
  return new;
end $$;
revoke all on function private.notify_staff_customer_activity() from public,anon,authenticated;

create trigger staff_customer_booking_notice after insert on public.shipments
for each row execute function private.notify_staff_customer_activity();
create trigger staff_customer_request_notice after insert on public.customer_requests
for each row execute function private.notify_staff_customer_activity();
create trigger staff_support_request_notice after insert on public.support_tickets
for each row execute function private.notify_staff_customer_activity();

grant select on public.support_tickets to authenticated;
create policy "Active admins can read support enquiries" on public.support_tickets
for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid())
    and coalesce(p.staff_active,true) and (p.is_admin or lower(p.role)='admin'))
);

-- Follow the individual published date rows used by the booking screens.
drop trigger if exists schedule_postcode_notification on public.collection_schedules;

create or replace function private.emit_collection_date_notice(p_id uuid,p_old_schedule uuid,p_old_date date)
returns void language plpgsql set search_path = '' as $$
declare
  v_new boolean;
  v_id uuid := p_id;
  v_title text;
  v_body text;
  v_date public.route_collection_dates%rowtype;
  v_schedule public.collection_schedules%rowtype;
begin
  select * into v_date from public.route_collection_dates where id=p_id;
  v_new := coalesce(v_date.published and v_date.deleted_at is null and v_date.pickup_on>=current_date,false);
  select * into v_schedule from public.collection_schedules
    where id=case when v_new then v_date.schedule_id else p_old_schedule end
      and deleted_at is null and approved is distinct from false;
  if v_schedule.id is null then return; end if;
  if v_new then
    v_title := case when p_old_date is not null then 'Collection schedule changed' else 'New collection date for your area' end;
    v_body := v_schedule.route || ' is scheduled for ' || to_char(v_date.pickup_on,'FMDay FMDD FMMonth YYYY') || '.';
  else
    v_title := 'Collection date withdrawn';
    v_body := v_schedule.route || ' on ' || to_char(p_old_date,'FMDay FMDD FMMonth YYYY') || ' was removed from the schedule. Check your booking or contact our team.';
  end if;
  with ireland_cities as (
    select upper(regexp_replace(city,'[^A-Za-z0-9]','','g')) name
    from public.app_configuration c
    cross join lateral jsonb_array_elements(coalesce(c.value->'ireland','[]'::jsonb)) t
    cross join lateral jsonb_array_elements_text(coalesce(t->'cities','[]'::jsonb)) city
    where c.key = 'route_templates' and c.active
      and public.canonical_route_name(t->>'route') = public.canonical_route_name(v_schedule.route)
    union
    select upper(regexp_replace(area,'[^A-Za-z0-9]','','g'))
    from unnest(v_schedule.areas || array[v_schedule.route]) area
  ), booked as (
    select distinct s.user_id
    from public.shipments s
    where p_old_date is not null and s.user_id is not null and s.deleted_at is null
      and s.collection_schedule_id = p_old_schedule
      and lower(coalesce(s.collection_status,'')) <> 'collected'
      and lower(coalesce(s.status,'')) not in ('cancelled','canceled','delivered')
      and (s.metadata->'collection'->>'dateId' = v_id::text
        or public.parse_schedule_date(s.metadata->'collection'->>'date') = p_old_date)
  )
  insert into public.notifications(user_id,title,message,type,related_id,is_read)
  select p.id,v_title,v_body,'schedule',v_id,false
  from public.profiles p
  where not (coalesce(p.is_admin,false) or lower(coalesce(p.role,'customer')) <> 'customer')
    and coalesce(p.notification_preferences->>'schedule','true') <> 'false'
    and (
      p.id in (select user_id from booked)
      or (
        case when lower(coalesce(v_schedule.country,'')) like '%ireland%' then
          lower(coalesce(p.country,'')) like '%ireland%'
          and upper(regexp_replace(coalesce(p.pickup_city,''),'[^A-Za-z0-9]','','g')) in (select name from ireland_cities where name <> '')
        else
          lower(coalesce(p.country,'')) not like '%ireland%'
          and p.postal_code is not null
          and public.canonical_route_name(public.postcode_collection_route(p.postal_code)) = public.canonical_route_name(v_schedule.route)
        end)
    );
end $$;
revoke all on function private.emit_collection_date_notice(uuid,uuid,date) from public,anon,authenticated;

create or replace function private.notify_collection_date()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_new boolean := false;
  v_old boolean := false;
  v_old_date date;
  v_old_schedule uuid;
begin
  if tg_op <> 'INSERT' then
    v_old := old.published and old.deleted_at is null and old.pickup_on >= current_date;
    if v_old then v_old_date := old.pickup_on; v_old_schedule := old.schedule_id; end if;
  end if;
  if tg_op <> 'DELETE' then
    v_new := new.published and new.deleted_at is null and new.pickup_on >= current_date;
  end if;
  if not (v_old or v_new) then return null; end if;
  if tg_op = 'UPDATE' and v_new and v_old and
    (new.schedule_id,new.pickup_on) is not distinct from (old.schedule_id,old.pickup_on) then return null; end if;
  perform private.emit_collection_date_notice(case when tg_op='DELETE' then old.id else new.id end,v_old_schedule,v_old_date);
  return null;
end $$;
revoke all on function private.notify_collection_date() from public,anon,authenticated;
create trigger published_collection_date_notice
after insert or update of published,deleted_at,pickup_on,schedule_id or delete on public.route_collection_dates
for each row execute function private.notify_collection_date();

-- Generated schedules may already have a date row. Publish their notices when the
-- parent schedule becomes public by passing the date through the same trigger.
create or replace function private.notify_approved_schedule_dates()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_date_id uuid;
begin
  for v_date_id in
    select id from public.route_collection_dates
    where schedule_id=new.id and published and deleted_at is null and pickup_on>=current_date
  loop
    perform private.emit_collection_date_notice(v_date_id,null,null);
  end loop;
  return new;
end $$;
revoke all on function private.notify_approved_schedule_dates() from public,anon,authenticated;
create trigger newly_approved_schedule_notice
after update of approved on public.collection_schedules
for each row when (old.approved=false and new.approved=true and new.deleted_at is null)
execute function private.notify_approved_schedule_dates();

create or replace function private.notify_booking_reschedule()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_date date := public.parse_schedule_date(new.metadata->'collection'->>'date');
begin
  if v_date is not null and new.user_id is not null and new.deleted_at is null
    and v_date is distinct from public.parse_schedule_date(old.metadata->'collection'->>'date')
    and coalesce(new.metadata->'collection'->>'rescheduledAt','') <> coalesce(old.metadata->'collection'->>'rescheduledAt','')
    and coalesce((select notification_preferences->>'schedule' from public.profiles where id=new.user_id),'true') <> 'false' then
    insert into public.notifications(user_id,title,message,type,related_id,is_read)
    values(new.user_id,'Your collection date changed',
      coalesce(new.customer_reference,new.tracking_number,'Your booking') || ' is now due for collection on ' ||
      to_char(v_date,'FMDay FMDD FMMonth YYYY') || '.', 'schedule_booking',new.id,false);
  end if;
  return new;
end $$;
revoke all on function private.notify_booking_reschedule() from public,anon,authenticated;
create trigger customer_booking_reschedule_notice after update of metadata on public.shipments
for each row execute function private.notify_booking_reschedule();

create or replace function private.publish_customer_notice(p_notice_id uuid,p_title text,p_message text,p_type text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if not exists (select 1 from public.profiles p where p.id=auth.uid()
    and coalesce(p.staff_active,true) and (p.is_admin or lower(p.role)='admin')) then
    raise exception 'Admin access required' using errcode='42501';
  end if;
  if p_notice_id is null or p_type is null or p_type not in ('promotion','announcement')
    or coalesce(length(btrim(p_title)),0) not between 1 and 100
    or coalesce(length(btrim(p_message)),0) not between 1 and 4000 then
    raise exception 'Enter a title and message within the character limits';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_notice_id::text,0));
  select (details->>'recipients')::integer into v_count from public.audit_logs
    where entity_type='CUSTOMER_NOTICE' and entity_id=p_notice_id and action='PUBLISH_CUSTOMER_NOTICE';
  if found then return v_count; end if;

  insert into public.notifications(user_id,title,message,type,related_id,is_read)
  select p.id,btrim(p_title),btrim(p_message),p_type,p_notice_id,false
  from public.profiles p
  where not coalesce(p.is_admin,false) and lower(coalesce(p.role,'customer'))='customer'
    and (p_type <> 'promotion' or p.notification_preferences->>'promotion' = 'true');
  get diagnostics v_count = row_count;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
  values(auth.uid(),'PUBLISH_CUSTOMER_NOTICE','CUSTOMER_NOTICE',p_notice_id,
    jsonb_build_object('title',btrim(p_title),'message',btrim(p_message),'type',p_type,'recipients',v_count));
  return v_count;
end $$;
revoke all on function private.publish_customer_notice(uuid,text,text,text) from public,anon,authenticated;
grant execute on function private.publish_customer_notice(uuid,text,text,text) to authenticated;
create function public.publish_customer_notice(p_notice_id uuid,p_title text,p_message text,p_type text)
returns integer language sql security invoker set search_path = '' as $$
  select private.publish_customer_notice(p_notice_id,p_title,p_message,p_type);
$$;
revoke all on function public.publish_customer_notice(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.publish_customer_notice(uuid,text,text,text) to authenticated;

-- Expo device tokens and push work items are private. The inbox stays the source
-- of truth, and the lock-screen message contains no shipment or payment details.
create table private.customer_push_devices (
  token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);
alter table private.customer_push_devices enable row level security;
create index customer_push_devices_user_idx on private.customer_push_devices(user_id);

create table private.customer_push_queue (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  token text not null references private.customer_push_devices(token) on delete cascade,
  state text not null default 'queued' check (state in ('queued','sending','receipt_due','checking','delivered','failed')),
  attempts integer not null default 0,
  next_attempt timestamptz not null default now(),
  request_id bigint,
  receipt_id text,
  last_error text,
  primary key (notification_id,token)
);
alter table private.customer_push_queue enable row level security;
create index customer_push_queue_token_idx on private.customer_push_queue(token);
create index customer_push_queue_work_idx on private.customer_push_queue(next_attempt)
  where state in ('queued','sending','receipt_due','checking');

create or replace function private.set_customer_push_device(p_token text,p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to manage phone notifications' using errcode='42501'; end if;
  if p_token is null or length(p_token)>128 or p_token !~ '^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$' then
    raise exception 'Invalid Expo push token';
  end if;
  if p_enabled then
    insert into private.customer_push_devices(token,user_id)
    values(p_token,auth.uid()) on conflict(token) do update set user_id=excluded.user_id,updated_at=now();
  else
    delete from private.customer_push_devices where token=p_token and user_id=auth.uid();
  end if;
end $$;
revoke all on function private.set_customer_push_device(text,boolean) from public,anon,authenticated;
grant execute on function private.set_customer_push_device(text,boolean) to authenticated;

create function public.set_customer_push_device(p_token text,p_enabled boolean)
returns void language sql security invoker set search_path = '' as $$
  select private.set_customer_push_device(p_token,p_enabled);
$$;
revoke all on function public.set_customer_push_device(text,boolean) from public,anon,authenticated;
grant execute on function public.set_customer_push_device(text,boolean) to authenticated;

create or replace function private.enqueue_customer_push()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.type in ('schedule','schedule_booking','promotion','announcement') then
    insert into private.customer_push_queue(notification_id,token)
    select new.id,d.token from private.customer_push_devices d where d.user_id=new.user_id
    on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function private.enqueue_customer_push() from public,anon,authenticated;
create trigger enqueue_customer_push after insert on public.notifications
for each row execute function private.enqueue_customer_push();

create or replace function private.process_customer_push()
returns void language plpgsql set search_path = '' as $$
declare
  v_job record;
  v_resp jsonb;
  v_ticket jsonb;
  v_error text;
  v_request bigint;
begin
  -- Clear jobs belonging to a previous account on a shared phone.
  delete from private.customer_push_queue q
  using private.customer_push_devices d, public.notifications n
  where d.token=q.token and n.id=q.notification_id and d.user_id<>n.user_id;

  for v_job in
    select q.*, n.type, r.status_code, r.content, r.error_msg, r.timed_out,
      coalesce(p.notification_preferences->>'schedule','true') <> 'false' as schedules_enabled,
      coalesce(p.notification_preferences->>'promotion','false') = 'true' as promotions_enabled
    from private.customer_push_queue q
    join public.notifications n on n.id=q.notification_id
    join public.profiles p on p.id=n.user_id
    left join net._http_response r on r.id=q.request_id
    where q.state in ('queued','sending','receipt_due','checking') and q.next_attempt<=now()
    order by q.next_attempt
    limit 100 for update of q skip locked
  loop
    v_error := null;
    v_resp := null;
    v_ticket := null;
    if v_job.state='queued' then
      if (v_job.type in ('schedule','schedule_booking') and not v_job.schedules_enabled)
        or (v_job.type='promotion' and not v_job.promotions_enabled) then
        update private.customer_push_queue set state='failed',last_error='Preference disabled'
        where notification_id=v_job.notification_id and token=v_job.token;
        continue;
      end if;
      v_request := net.http_post(
        url:='https://exp.host/--/api/v2/push/send',
        body:=jsonb_build_object(
          'to',v_job.token,
          'title','Zimbabwe Shipping',
          'body',case when v_job.type='promotion' then 'A new offer is available. Open the app to read it.'
            when v_job.type in ('schedule','schedule_booking') then 'Your collection schedule has an update. Open the app for details.'
            else 'You have a new message. Open the app to read it.' end,
          'sound','default','channelId','customer-updates','ttl',86400,
          'data',jsonb_build_object('notificationId',v_job.notification_id)),
        headers:='{"Content-Type":"application/json","Accept":"application/json"}',
        timeout_milliseconds:=10000
      );
      update private.customer_push_queue
      set state='sending',request_id=v_request,attempts=attempts+1,next_attempt=now()+interval '1 minute'
      where notification_id=v_job.notification_id and token=v_job.token;
      continue;
    end if;

    if v_job.state='receipt_due' then
      v_request := net.http_post(
        url:='https://exp.host/--/api/v2/push/getReceipts',
        body:=jsonb_build_object('ids',jsonb_build_array(v_job.receipt_id)),
        headers:='{"Content-Type":"application/json","Accept":"application/json"}',
        timeout_milliseconds:=10000
      );
      update private.customer_push_queue
      set state='checking',request_id=v_request,attempts=attempts+1,next_attempt=now()+interval '1 minute'
      where notification_id=v_job.notification_id and token=v_job.token;
      continue;
    end if;

    if v_job.status_code=200 then
      begin
        v_resp := v_job.content::jsonb;
      exception when invalid_text_representation then
        v_resp := null;
      end;
      v_ticket := case when v_job.state='checking' then v_resp->'data'->v_job.receipt_id else v_resp->'data' end;
      if v_ticket->>'status'='ok' then
        update private.customer_push_queue
        set state=case when v_job.state='checking' then 'delivered' else 'receipt_due' end,
          receipt_id=coalesce(v_ticket->>'id',receipt_id),
          attempts=0,request_id=null,next_attempt=now()+interval '15 minutes',last_error=null
        where notification_id=v_job.notification_id and token=v_job.token;
        continue;
      end if;
    end if;

    v_error := coalesce(v_ticket->'details'->>'error',v_resp->'errors'->0->>'code',v_job.error_msg,
      case when v_job.status_code is null then 'No response'
        when v_job.status_code=200 then 'Receipt unavailable'
        else 'HTTP '||v_job.status_code end);
    if v_error='DeviceNotRegistered' then
      delete from private.customer_push_devices where token=v_job.token;
    else
      update private.customer_push_queue
      set state=case
          when v_job.attempts>=5 then 'failed'
          when v_job.state='checking' then 'receipt_due'
          when v_job.status_code is null or v_job.status_code in (429,500,502,503,504)
            or v_error='MessageRateExceeded' then 'queued'
          else 'failed' end,
        last_error=left(v_error,150),request_id=null,next_attempt=now()+interval '5 minutes'*v_job.attempts
      where notification_id=v_job.notification_id and token=v_job.token;
    end if;
  end loop;

  delete from private.customer_push_queue q using public.notifications n
    where q.notification_id=n.id and n.created_at<now()-interval '30 days';
end $$;
revoke all on function private.process_customer_push() from public,anon,authenticated;
select cron.schedule('customer-phone-notifications','* * * * *','select private.process_customer_push()');
notify pgrst,'reload schema';
