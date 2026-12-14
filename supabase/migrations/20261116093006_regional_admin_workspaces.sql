alter table public.customer_requests add column collection_country text;
alter table public.support_tickets add column collection_country text;

create table private.regional_admin_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  region text not null check (region in ('UK','Ireland'))
);
alter table private.regional_admin_accounts enable row level security;

create table private.regional_record_assignments (
  kind text not null check (kind in ('booking','quote','enquiry','support')),
  record_id uuid not null,
  region text not null check (region in ('UK','Ireland')),
  primary key(kind,record_id)
);
alter table private.regional_record_assignments enable row level security;

create table private.staff_first_responses (
  kind text not null check (kind in ('booking','quote','enquiry','support')),
  record_id uuid not null,
  actor_id uuid references public.profiles(id) on delete set null,
  responded_at timestamptz not null default now(),
  primary key(kind,record_id)
);
alter table private.staff_first_responses enable row level security;

create function private.admin_workspace_region()
returns text language sql stable security definer set search_path='' as $$
  select case
    when coalesce(p.staff_active,true) and (p.is_admin or p.role='admin') then 'Company'
    when coalesce(p.staff_active,true) and p.role='customer' then a.region
  end
  from public.profiles p left join private.regional_admin_accounts a on a.user_id=p.id
  where p.id=auth.uid();
$$;

create function private.collection_business_region(value text)
returns text language sql immutable set search_path='' as $$
  select case lower(trim(value))
    when 'ireland' then 'Ireland' when 'northern ireland' then 'Ireland'
    when 'republic of ireland' then 'Ireland' when 'ie' then 'Ireland'
    when 'uk' then 'UK' when 'gb' then 'UK' when 'united kingdom' then 'UK'
    when 'england' then 'UK' when 'scotland' then 'UK' when 'wales' then 'UK'
    when 'great britain' then 'UK'
  end;
$$;

create function private.shipment_workspace_region(s public.shipments)
returns text language sql stable set search_path='' as $$
  with evidence as (
    select private.collection_business_region(cs.country) as route_region,
      coalesce(private.collection_business_region(s.metadata->'bookingDraft'->>'country'),
               private.collection_business_region(s.metadata->'sender'->>'country'),
               private.collection_business_region(s.metadata->'collection'->>'country'),
               private.collection_business_region(s.origin)) as booking_region
    from (select 1) seed left join public.collection_schedules cs on cs.id=s.collection_schedule_id
  )
  select coalesce(
    (select region from private.regional_record_assignments where kind='booking' and record_id=s.id),
    case when route_region is null or booking_region is null or route_region=booking_region
      then coalesce(route_region,booking_region) end
  ) from evidence;
$$;

create function private.customer_work_queue()
returns table(kind text,id uuid,region text,label text,status text,created_at timestamptz,body text,source_response timestamptz,source_actor uuid)
language sql stable set search_path='' as $$
  select 'booking',s.id,private.shipment_workspace_region(s),
    coalesce(s.customer_reference,s.tracking_number,'Booking'),s.status,s.created_at,
    concat_ws(' · ',s.origin,s.goods_description),null::timestamptz,null::uuid
  from public.shipments s where s.deleted_at is null
  union all
  select 'quote',q.id,coalesce(a.region,private.shipment_workspace_region(s),
    coalesce(private.collection_business_region(q.sender_details->>'country'),
      private.collection_business_region(q.sender_details->>'pickupCountry'),
      private.collection_business_region(q.sender_details->>'origin'),
      private.collection_business_region(substring(q.description from '^\[([^]]+)\]')))),
    coalesce(q.name,'Quote request'),q.status,q.created_at,q.description,
    case when q.quoted_by is not null then q.quoted_at end,q.quoted_by
  from public.custom_quotes q left join public.shipments s on s.id=coalesce(q.booked_shipment_id,q.shipment_id)
  left join private.regional_record_assignments a on a.kind='quote' and a.record_id=q.id
  where q.deleted_at is null
  union all
  select 'enquiry',q.id,coalesce(a.region,private.shipment_workspace_region(s),private.collection_business_region(q.collection_country)),
    coalesce(q.customer_name,q.request_type,'Enquiry'),q.status,q.created_at,q.message,q.handled_at,q.handled_by
  from public.customer_requests q left join public.shipments s on s.id=q.shipment_id
  left join private.regional_record_assignments a on a.kind='enquiry' and a.record_id=q.id
  where not (q.shipment_id is not null and lower(coalesce(q.request_type,''))='ai booking')
  union all
  select 'support',q.id,coalesce(a.region,private.collection_business_region(q.collection_country)),q.subject,q.status,q.created_at,q.message,null::timestamptz,null::uuid
  from public.support_tickets q
  left join private.regional_record_assignments a on a.kind='support' and a.record_id=q.id;
$$;

create function private.staff_workspace_role()
returns text language sql stable security definer set search_path='' as $$
  select private.admin_workspace_region();
$$;
create function public.staff_workspace_role()
returns text language sql stable security invoker set search_path='' as $$
  select private.staff_workspace_role();
$$;
revoke all on function private.staff_workspace_role(), public.staff_workspace_role() from public,anon;
grant execute on function private.staff_workspace_role(), public.staff_workspace_role() to authenticated;

create function private.staff_regional_workspace(p_view text, p_region text, p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_role text:=private.admin_workspace_region(); v_region text; v_result jsonb;
begin
  if v_role is null then raise exception 'Workspace access required' using errcode='42501'; end if;
  v_region:=case when v_role='Company' then p_region else v_role end;
  if v_region is not null and v_region not in ('UK','Ireland','Unassigned') then
    raise exception 'Choose a valid region';
  end if;
  if p_view in ('booking','quote','enquiry','support','unassigned','waiting') then
    if p_view='unassigned' and v_role<>'Company' then raise exception 'Company access required' using errcode='42501'; end if;
    select coalesce(jsonb_agg(to_jsonb(q) order by case when p_view='waiting' then q.created_at end,q.created_at desc,q.id),'[]') into v_result
    from (
      select q.kind,q.id,q.region,q.label,q.status,q.created_at,q.body,
        coalesce(r.responded_at,q.source_response) as responded_at,
        p.full_name as responded_by,
        case q.kind
          when 'quote' then (select coalesce(phone_number,email) from public.custom_quotes where id=q.id)
          when 'enquiry' then (select whatsapp_number from public.customer_requests where id=q.id)
          else null
        end as contact,
        case when q.kind='booking' then jsonb_build_object(
          'invoice_number',s.metadata->'invoice'->>'invoiceNumber',
          'currency',coalesce(s.metadata->'invoice'->>'currency',case when q.region='Ireland' then 'EUR' else 'GBP' end),
          'total',public.invoice_total(s.metadata->'invoice'),
          'paid',public.invoice_paid_amount(s.metadata->'invoice'),
          'pickup',s.metadata->'sender'->>'address',
          'phone',s.metadata->'sender'->>'phone',
          'route',s.metadata->'collection'->>'route') end as booking
      from private.customer_work_queue() q
      left join public.shipments s on q.kind='booking' and s.id=q.id
      left join private.staff_first_responses r on r.kind=q.kind and r.record_id=q.id
      left join public.profiles p on p.id=coalesce(r.actor_id,q.source_actor)
      where (q.kind=p_view or (p_view='unassigned' and q.region is null) or (p_view='waiting' and r.responded_at is null and q.source_response is null and case when q.kind='booking' then lower(coalesce(q.status,'')) in ('pending','confirmed','booking confirmed','ready for pickup') else lower(coalesce(q.status,'')) not in ('cancelled','canceled','booked','completed','rejected','resolved','closed','contacted','approved') end))
        and (v_region is null or coalesce(q.region,'Unassigned')=v_region)
      order by case when p_view='waiting' then q.created_at end, q.created_at desc,q.id offset greatest(coalesce(p_offset,0),0) limit 50
    ) q;
  elsif p_view='accounts' and v_role='Company' then
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'email',p.email,'label',coalesce(p.full_name,p.email),'region',a.region) order by a.region,p.email),'[]')
      into v_result from private.regional_admin_accounts a join public.profiles p on p.id=a.user_id;
  elsif p_view='schedule' then
    select jsonb_build_object('routes',coalesce((
      select jsonb_agg(jsonb_build_object('id',s.id,'route',s.route,'region',private.collection_business_region(s.country)) order by s.route)
      from public.collection_schedules s where s.deleted_at is null and s.approved is distinct from false
        and (v_region is null or private.collection_business_region(s.country)=v_region)
    ),'[]'),'drivers',coalesce((
      select jsonb_agg(jsonb_build_object('id',p.id,'label',coalesce(p.full_name,p.email)) order by p.full_name)
      from public.profiles p where p.role='driver' and coalesce(p.staff_active,true) and not coalesce(p.on_leave,false)
        and coalesce(p.driver_type,'both')<>'delivery'
    ),'[]'),'dates',coalesce((
      select jsonb_agg(to_jsonb(d) order by d.pickup_on,d.route) from (
        select d.id,d.pickup_on,s.route from public.route_collection_dates d join public.collection_schedules s on s.id=d.schedule_id
        where d.published and d.deleted_at is null and s.deleted_at is null and s.approved is distinct from false
          and d.pickup_on>=current_date and (v_region is null or private.collection_business_region(s.country)=v_region)
        order by d.pickup_on,s.route limit 100
      ) d
    ),'[]')) into v_result;
  elsif p_view='runs' then
    with scoped as (
      select r.id,r.route_name,r.run_date,r.run_type,r.status,p.full_name as driver,count(*) as stops,
        count(*) filter(where st.status='completed') as completed,
        count(*) filter(where st.status='failed') as missed,
        min(private.shipment_workspace_region(s)) as region
      from public.driver_runs r join public.driver_run_stops st on st.run_id=r.id
      join public.shipments s on s.id=st.shipment_id
      left join public.profiles p on p.id=r.driver_id
      group by r.id,p.full_name
      having v_region is null or bool_and(private.shipment_workspace_region(s) is not distinct from v_region)
      order by r.run_date desc,r.id limit 50 offset greatest(coalesce(p_offset,0),0)
    )
    select coalesce(jsonb_agg(to_jsonb(scoped) order by run_date desc,id),'[]') into v_result from scoped;
  elsif p_view='groups' then
    with scoped as (
      select r.id,r.route,r.collection_date,r.status,count(*) as shipments
      from public.collection_runs r join public.shipments s on s.collection_run_id=r.id and s.deleted_at is null
      where r.deleted_at is null and (v_region is null or private.collection_business_region(r.country)=v_region)
      group by r.id
      having v_region is null or bool_and(private.shipment_workspace_region(s) is not distinct from v_region)
      order by r.collection_date desc,r.id limit 50 offset greatest(coalesce(p_offset,0),0)
    )
    select coalesce(jsonb_agg(to_jsonb(scoped) order by collection_date desc,id),'[]') into v_result from scoped;
  elsif p_view='missed' then
    with scoped as (
      select st.id,coalesce(s.customer_reference,s.tracking_number,'Booking') reference,
        r.route_name,r.run_date,st.failure_reason
      from public.driver_run_stops st join public.driver_runs r on r.id=st.run_id
      join public.shipments s on s.id=st.shipment_id and s.deleted_at is null
      where st.stop_type='collection' and st.status='failed'
        and coalesce(st.failure_note,'') not like '%Rescheduled to%'
        and lower(coalesce(s.collection_status,''))<>'collected'
        and lower(coalesce(s.status,'')) in ('pending','confirmed','booking confirmed')
        and (v_region is null or private.shipment_workspace_region(s)=v_region)
      order by r.run_date desc,st.id limit 50 offset greatest(coalesce(p_offset,0),0)
    )
    select coalesce(jsonb_agg(to_jsonb(scoped) order by run_date desc,id),'[]') into v_result from scoped;
  elsif p_view='overview' then
    with queue as materialized (
      select q.*,coalesce(r.responded_at,q.source_response) responded_at
      from private.customer_work_queue() q left join private.staff_first_responses r on r.kind=q.kind and r.record_id=q.id
      where v_region is null or coalesce(q.region,'Unassigned')=v_region
    ), invoices as (
      select q.region,p.name period,
        coalesce(s.metadata->'invoice'->>'currency',case when q.region='Ireland' then 'EUR' else 'GBP' end) as currency,
        public.invoice_total(s.metadata->'invoice') total,public.invoice_paid_amount(s.metadata->'invoice') paid,
        s.metadata->'invoice'->>'paid'='true' as settled,
        public.parse_schedule_date(s.metadata->'invoice'->>'dueDate') due
      from queue q join public.shipments s on q.kind='booking' and s.id=q.id
      left join public.collection_periods p on p.id=s.collection_period_id
      where nullif(s.metadata->'invoice'->>'invoiceNumber','') is not null
        and nullif(s.metadata->'invoice'->>'deletedAt','') is null
    ), finance as (
      select currency,count(*) invoices,sum(total) invoiced,sum(paid) received,
        sum(case when settled then 0 else greatest(total-paid,0) end) outstanding,
        sum(case when not coalesce(settled,false) and due<current_date then greatest(total-paid,0) else 0 end) overdue
      from invoices group by currency
    ), periods as (
      select coalesce(period,'Unassigned') period,currency,sum(total) invoiced,sum(paid) received,
        sum(case when settled then 0 else greatest(total-paid,0) end) outstanding
      from invoices group by period,currency
    ), quote_issued as (
      select q.id,min(a.created_at) issued_at from queue q
      join public.audit_logs a on a.entity_id=q.id and a.entity_type='CUSTOM_QUOTE'
        and a.action='QUOTE_APPROVE' and a.user_id is not null and a.created_at>=q.created_at
      where q.kind='quote' group by q.id
    ), response as (
      select kind,count(*) received,
        count(*) filter(where responded_at is null and case when kind='booking' then lower(coalesce(status,'')) in ('pending','confirmed','booking confirmed','ready for pickup') else lower(coalesce(status,'')) not in ('cancelled','canceled','booked','completed','rejected','resolved','closed','contacted','approved') end) waiting,
        min(created_at) filter(where responded_at is null and case when kind='booking' then lower(coalesce(status,'')) in ('pending','confirmed','booking confirmed','ready for pickup') else lower(coalesce(status,'')) not in ('cancelled','canceled','booked','completed','rejected','resolved','closed','contacted','approved') end) oldest,
        round((percentile_cont(0.5) within group(order by extract(epoch from responded_at-created_at)/3600)
          filter(where responded_at>=created_at))::numeric,1) median_hours,
        round((percentile_cont(0.5) within group(order by extract(epoch from i.issued_at-created_at)/3600)
          filter(where i.issued_at is not null))::numeric,1) median_quote_hours
      from queue q left join quote_issued i on i.id=q.id where kind in ('booking','quote','enquiry','support') group by kind
    ), performance as (
      select q.region,coalesce(p.full_name,'Unassigned driver') driver,r.driver_id,r.route_name,
        count(*) planned,count(*) filter(where st.status='completed') completed,
        count(*) filter(where st.status='failed') missed,
        count(*) filter(where st.reschedule_requested_at is not null or st.reschedule_status is not null and st.reschedule_status not in ('none','not_requested')) rescheduled
      from queue q join public.driver_run_stops st on q.kind='booking' and st.shipment_id=q.id
      join public.driver_runs r on r.id=st.run_id
      left join public.profiles p on p.id=r.driver_id
      where st.stop_type='collection' and r.status<>'cancelled' and r.run_date>=current_date-29 and r.run_date<=current_date
      group by q.region,p.full_name,r.driver_id,r.route_name
    )
    select jsonb_build_object(
      'finance',coalesce((select jsonb_agg(to_jsonb(f) order by f.currency) from finance f),'[]'),
      'periods',coalesce((select jsonb_agg(to_jsonb(p) order by p.period,p.currency) from periods p),'[]'),
      'response',coalesce((select jsonb_agg(to_jsonb(r) order by r.kind) from response r),'[]'),
      'performance',coalesce((select jsonb_agg(to_jsonb(p) order by p.driver,p.route_name) from performance p),'[]'),
      'unassigned',case when v_role='Company' then (select count(*) from queue where region is null) end
    ) into v_result;
  else raise exception 'Unknown workspace view';
  end if;
  return v_result;
end $$;

create function public.staff_regional_workspace(p_view text,p_region text default null,p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$
  select private.staff_regional_workspace(p_view,p_region,p_offset);
$$;
revoke all on function private.staff_regional_workspace(text,text,integer),public.staff_regional_workspace(text,text,integer) from public,anon;
grant execute on function private.staff_regional_workspace(text,text,integer),public.staff_regional_workspace(text,text,integer) to authenticated;
create function private.assert_regional_shipment(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_role text:=private.admin_workspace_region(); v_region text;
begin
  select private.shipment_workspace_region(s) into v_region from public.shipments s
  where s.id=p_id and s.deleted_at is null for update;
  if not found or v_role is null or (v_role<>'Company' and v_region is distinct from v_role) then
    raise exception 'Shipment unavailable in your workspace' using errcode='42501';
  end if;
end $$;

create function private.assert_regional_quote(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_role text:=private.admin_workspace_region(); v_region text;
begin
  perform 1 from public.custom_quotes where id=p_id and deleted_at is null for update;
  if not found then raise exception 'Quote unavailable in your workspace' using errcode='42501'; end if;
  select region into v_region from private.customer_work_queue() where kind='quote' and id=p_id;
  if v_role is null or (v_role<>'Company' and v_region is distinct from v_role) then
    raise exception 'Quote unavailable in your workspace' using errcode='42501';
  end if;
end $$;

create function private.regional_workspace_action(p_action text,p_id uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_role text:=private.admin_workspace_region();
  v_region text:=p_data->>'region';
  v_kind text:=p_data->>'kind';
  v_actor uuid:=auth.uid();
  v_target public.profiles%rowtype;
  v_record_region text;
begin
  if v_role is null then raise exception 'Workspace access required' using errcode='42501'; end if;
  case p_action
    when 'assign_account', 'remove_account' then
      if v_role<>'Company' then raise exception 'Company access required' using errcode='42501'; end if;
      select p.* into v_target from public.profiles p join auth.users u on u.id=p.id
      where lower(u.email)=lower(trim(p_data->>'email')) and u.email_confirmed_at is not null
      for update of p;
      if not found or v_target.is_admin or v_target.role is distinct from 'customer'
        or not coalesce(v_target.staff_active,true)
        or exists(select 1 from public.user_role_assignments a where a.user_id=v_target.id)
        or exists(select 1 from public.shipments s where s.user_id=v_target.id and s.deleted_at is null) then
        raise exception 'Use an active dedicated account without another staff role';
      end if;
      if p_action='assign_account' then
        if v_region is null or v_region not in ('UK','Ireland') then raise exception 'Choose UK or Ireland'; end if;
        insert into private.regional_admin_accounts(user_id,region) values(v_target.id,v_region)
        on conflict(user_id) do update set region=excluded.region;
      else
        delete from private.regional_admin_accounts where user_id=v_target.id;
      end if;
      p_id:=v_target.id;
      v_kind:='account';
    when 'assign_record' then
      if v_role<>'Company' then raise exception 'Company access required' using errcode='42501'; end if;
      if v_region is null or v_region not in ('UK','Ireland') then raise exception 'Choose UK or Ireland'; end if;
      case v_kind
        when 'booking' then perform 1 from public.shipments where id=p_id and deleted_at is null for update;
        when 'quote' then perform 1 from public.custom_quotes where id=p_id and deleted_at is null for update;
        when 'enquiry' then perform 1 from public.customer_requests where id=p_id for update;
        when 'support' then perform 1 from public.support_tickets where id=p_id for update;
        else raise exception 'Unknown record type';
      end case;
      if not found then raise exception 'Record unavailable'; end if;
      insert into private.regional_record_assignments(kind,record_id,region)
      values(v_kind,p_id,v_region) on conflict(kind,record_id) do update set region=excluded.region;
    when 'respond' then
      case v_kind
        when 'booking' then perform 1 from public.shipments where id=p_id and deleted_at is null for update;
        when 'enquiry' then perform 1 from public.customer_requests where id=p_id for update;
        when 'support' then perform 1 from public.support_tickets where id=p_id for update;
        else raise exception 'Use the quote response action for quotes';
      end case;
      select q.region into v_record_region from private.customer_work_queue() q where q.kind=v_kind and q.id=p_id;
      if not found or (v_role<>'Company' and v_record_region is distinct from v_role) then
        raise exception 'Record unavailable in your workspace' using errcode='42501';
      end if;
      if length(trim(coalesce(p_data->>'note',''))) not between 1 and 1000 then
        raise exception 'Record what the staff member reviewed or communicated';
      end if;
      insert into private.staff_first_responses(kind,record_id,actor_id)
      values(v_kind,p_id,v_actor) on conflict do nothing;
      if not found then return jsonb_build_object('saved',true,'already_recorded',true); end if;
    else raise exception 'Unknown workspace action';
  end case;

  insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
  values(v_actor,'WORKSPACE_'||upper(p_action),upper(v_kind),p_id,
    jsonb_strip_nulls(jsonb_build_object('region',coalesce(v_region,v_record_region),'note',p_data->>'note')));
  return jsonb_build_object('saved',true);
end $$;

create function public.regional_workspace_action(p_action text,p_id uuid default null,p_data jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
  select private.regional_workspace_action(p_action,p_id,p_data);
$$;
revoke all on function private.regional_workspace_action(text,uuid,jsonb), public.regional_workspace_action(text,uuid,jsonb) from public,anon;
grant execute on function private.regional_workspace_action(text,uuid,jsonb), public.regional_workspace_action(text,uuid,jsonb) to authenticated;

create function private.capture_quote_first_response()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.quoted_at is not null and new.quoted_by=auth.uid() and private.admin_workspace_region() is not null
    and (new.quoted_at is distinct from old.quoted_at or old.quoted_by is distinct from new.quoted_by) then
    insert into private.staff_first_responses(kind,record_id,actor_id,responded_at)
    values('quote',new.id,auth.uid(),now())
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger regional_quote_first_response after update of quoted_at,quoted_by on public.custom_quotes
for each row execute function private.capture_quote_first_response();

revoke all on function private.admin_workspace_region(),private.customer_work_queue(),private.collection_business_region(text),
  private.shipment_workspace_region(public.shipments),private.assert_regional_shipment(uuid),private.assert_regional_quote(uuid),
  private.capture_quote_first_response() from public,anon,authenticated;

-- Restrict the legacy admin checks to active accounts.
-- Regional operators enter through the explicitly scoped permission checks.
CREATE OR REPLACE FUNCTION public.respond_custom_quote(p_quote_id uuid, p_action text, p_amount numeric DEFAULT NULL::numeric, p_currency text DEFAULT NULL::text, p_valid_until date DEFAULT NULL::date, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_quote public.custom_quotes%rowtype;
begin
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_quote(p_quote_id);
    if p_action='approve' and (p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity')) then raise exception 'Enter a valid quote amount'; end if;
    if p_action='approve' and upper(coalesce(p_currency,'')) <>
      (case when private.admin_workspace_region()='Ireland' then 'EUR' else 'GBP' end) then
      raise exception 'Use the collection region currency';
    end if;
  elsif not public.is_operations_admin() then raise exception 'Admin access required'; end if;
  select * into v_quote from public.custom_quotes where id = p_quote_id for update;
  if not found then raise exception 'Quote not found'; end if;
  if v_quote.status = 'booked' then raise exception 'This quote has already been booked'; end if;

  if p_action = 'approve' then
    if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the quoted price first'; end if;
    update public.custom_quotes set
      status = 'approved', quoted_amount = p_amount,
      currency = coalesce(upper(p_currency), currency, 'GBP'),
      valid_until = coalesce(p_valid_until, current_date + 30),
      admin_notes = coalesce(p_notes, admin_notes),
      quoted_by = auth.uid(), quoted_at = now(), updated_at = now()
    where id = p_quote_id returning * into v_quote;
  elsif p_action = 'reject' then
    update public.custom_quotes set status = 'rejected', admin_notes = coalesce(p_notes, admin_notes),
      quoted_by = auth.uid(), quoted_at = now(), updated_at = now()
    where id = p_quote_id returning * into v_quote;
  elsif p_action = 'request_info' then
    update public.custom_quotes set status = 'info_requested', admin_notes = coalesce(p_notes, admin_notes),
      quoted_by = auth.uid(), quoted_at = now(), updated_at = now()
    where id = p_quote_id returning * into v_quote;
  else
    raise exception 'Action must be approve, reject or request_info';
  end if;

  insert into public.audit_logs(user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'QUOTE_' || upper(p_action), 'CUSTOM_QUOTE', p_quote_id,
          jsonb_build_object('amount', p_amount, 'currency', v_quote.currency, 'notes', p_notes));

  if v_quote.user_id is not null then
    insert into public.notifications(user_id, title, message, type, related_id)
    values (v_quote.user_id,
      case p_action when 'approve' then 'Your quote is ready'
                    when 'reject' then 'Quote update'
                    else 'We need more information' end,
      case p_action
        when 'approve' then 'Your custom quote is ' || v_quote.currency || ' ' || to_char(v_quote.quoted_amount, 'FM999999990.00')
          || coalesce(' (valid until ' || to_char(v_quote.valid_until, 'DD Mon YYYY') || ')', '') || '. Open the app to book your shipment.'
        when 'reject' then coalesce('We could not quote this request: ' || p_notes, 'We could not quote this request. Ask Zimmy or contact the team for help.')
        else coalesce(p_notes, 'Please add more details to your quote request so the team can price it.') end,
      'quote', v_quote.id);
  end if;

  return to_jsonb(v_quote);
end $function$
;

CREATE OR REPLACE FUNCTION public.issue_shipment_invoice(p_shipment_id uuid, p_invoice jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ship public.shipments%rowtype;
  v_invoice jsonb;
  v_number text;
  v_actor uuid := auth.uid();
begin
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_shipment(p_shipment_id);
    if coalesce(p_invoice,'{}'::jsonb)<>'{}'::jsonb then raise exception 'Issue the saved shipment invoice' using errcode='42501'; end if;
  elsif not (public.is_operations_admin() or public.is_finance_staff()) then
    raise exception 'Admin or finance access required' using errcode = '42501';
  end if;

  select * into v_ship from public.shipments where id = p_shipment_id for update;
  if not found then
    raise exception 'Shipment % not found', p_shipment_id using errcode = 'P0002';
  end if;

  -- Start from what was checked, falling back to what the booking priced.
  v_invoice := coalesce(nullif(p_invoice, 'null'::jsonb), '{}'::jsonb);
  if v_invoice = '{}'::jsonb then
    v_invoice := coalesce(v_ship.metadata->'invoice', '{}'::jsonb);
  end if;

  -- An invoice with nothing on it is not an invoice.
  if coalesce(jsonb_array_length(
       case when jsonb_typeof(v_invoice->'items') = 'array' then v_invoice->'items' else '[]'::jsonb end
     ), 0) = 0 then
    raise exception 'Add at least one line before creating the invoice' using errcode = '22023';
  end if;

  v_number := nullif(trim(coalesce(
    v_ship.metadata->'invoice'->>'invoiceNumber',
    v_invoice->>'invoiceNumber')), '');
  if v_number is null then
    v_number := 'INV-' || coalesce(
      nullif(trim(v_ship.customer_reference), ''),
      replace(v_ship.tracking_number, 'ZIMSHIP-', ''),
      to_char(now(), 'YYYYMMDDHH24MISS'));
  end if;

  v_invoice := v_invoice || jsonb_build_object(
    'invoiceNumber', v_number,
    'issueDate', coalesce(nullif(v_invoice->>'issueDate', ''), to_char(now(), 'YYYY-MM-DD')),
    'dueDate', coalesce(nullif(v_invoice->>'dueDate', ''), to_char(now() + interval '14 days', 'YYYY-MM-DD')),
    'issuedAt', coalesce(v_ship.metadata->'invoice'->>'issuedAt', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SSOF')),
    'issuedBy', coalesce(v_ship.metadata->'invoice'->>'issuedBy', v_actor::text),
    -- Raising it again un-deletes it, which is what pressing Create means.
    'deletedAt', null);

  update public.shipments
     set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{invoice}', v_invoice, true),
         updated_at = now()
   where id = p_shipment_id;

  insert into public.shipment_events(shipment_id, event_type, actor_id, details)
  values (p_shipment_id, 'invoice_issued', v_actor, jsonb_build_object('invoiceNumber', v_number));

  return v_invoice;
end $function$
;

CREATE OR REPLACE FUNCTION public.record_invoice_payment(p_shipment_id uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ship public.shipments%rowtype;
  v_invoice jsonb;
  v_payments jsonb;
  v_entry jsonb;
  v_id text := nullif(trim(coalesce(p->>'id', '')), '');
  v_amount numeric := coalesce((p->>'amount')::numeric, 0);
  v_found boolean := false;
  v_next jsonb := '[]'::jsonb;
  v_row jsonb;
  v_sync text;
begin
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_shipment(p_shipment_id);
    if nullif(p->>'id','') is null then raise exception 'Payment identifier required'; end if;
  elsif not (public.is_operations_admin() or public.is_finance_staff()) then
    raise exception 'Admin or finance access required' using errcode = '42501';
  end if;
  if v_amount <= 0 or v_amount::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'A payment must be more than zero' using errcode = '22023';
  end if;

  select * into v_ship from public.shipments
   where id = p_shipment_id and deleted_at is null for update;
  if not found then
    raise exception 'Shipment not found' using errcode = 'P0002';
  end if;

  v_invoice := coalesce(v_ship.metadata->'invoice', '{}'::jsonb);
  if nullif(trim(coalesce(v_invoice->>'invoiceNumber', '')), '') is null then
    raise exception 'Raise the invoice before recording a payment against it'
      using errcode = '22023';
  end if;

  if v_invoice->>'deletedAt' is not null then
    raise exception 'Restore this invoice before recording payment' using errcode = '22023';
  end if;
  if nullif(trim(p->>'method'), '') is null then
    raise exception 'Payment method is required' using errcode = '22023';
  end if;
  -- Validate dates server-side too; statements cast this value later.
  perform coalesce(nullif(trim(p->>'date'), ''), to_char(now(), 'YYYY-MM-DD'))::date;

  v_payments := case when jsonb_typeof(v_invoice->'payments') = 'array'
                     then v_invoice->'payments' else '[]'::jsonb end;

  v_entry := jsonb_strip_nulls(jsonb_build_object(
    'id', coalesce(v_id, gen_random_uuid()::text),
    'amount', v_amount,
    'method', nullif(trim(coalesce(p->>'method', '')), ''),
    'date', coalesce(nullif(trim(coalesce(p->>'date', '')), ''), to_char(now(), 'YYYY-MM-DD')),
    'reference', nullif(trim(coalesce(p->>'reference', '')), ''),
    'note', nullif(trim(coalesce(p->>'note', '')), ''),
    'recordedBy', auth.uid()::text,
    'recordedAt', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SSOF')));

  -- Replace in place when the id matches, so a correction keeps its position in
  -- the ledger rather than jumping to the end of the statement.
  if v_id is not null then
    select coalesce(jsonb_agg(
             case when existing->>'id' = v_id then v_entry else existing end
             order by ord), '[]'::jsonb),
           bool_or(existing->>'id' = v_id)
      into v_next, v_found
      from jsonb_array_elements(v_payments) with ordinality t(existing, ord);
  end if;

  if not coalesce(v_found, false) then
    v_next := v_payments || jsonb_build_array(v_entry);
  end if;

  v_invoice := jsonb_set(v_invoice, '{payments}', v_next, true);

  v_invoice := v_invoice || jsonb_build_object('paid',
    public.invoice_total(v_invoice) > 0
    and public.invoice_paid_amount(v_invoice) >= public.invoice_total(v_invoice) - 0.005);

  update public.shipments
     set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{invoice}', v_invoice, true),
         updated_at = now()
   where id = p_shipment_id;

  v_sync := public.sync_driver_invoice_from_shipment(p_shipment_id, v_invoice);
  if v_sync is not null then
    raise exception 'Could not synchronize driver invoice: %', v_sync;
  end if;

  insert into public.shipment_events(shipment_id, event_type, actor_id, details)
  values (p_shipment_id,
          case when coalesce(v_found, false) then 'payment_corrected' else 'payment_recorded' end,
          auth.uid(), v_entry);

  select jsonb_build_object('payments', v_next, 'entry', v_entry) into v_row;
  return v_row;
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_add_collection_date(p_schedule_id uuid, p_date date, p_period_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_period uuid:=p_period_id;v_month text;v_row public.route_collection_dates%rowtype;
begin
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    if p_period_id is not null or not exists(select 1 from public.collection_schedules
      where id=p_schedule_id and deleted_at is null and approved is distinct from false
      and private.collection_business_region(country)=private.admin_workspace_region() for share) then
      raise exception 'Route unavailable in your workspace' using errcode='42501';
    end if;
  elsif auth.uid() is null or not coalesce(public.is_operations_admin(),false) then raise exception 'Operations access required'; end if;
  if p_date is null or p_date<current_date then raise exception 'Choose today or a future date'; end if;
  if not exists(select 1 from public.collection_schedules where id=p_schedule_id and deleted_at is null) then raise exception 'Route not found'; end if;
  if v_period is null then
    perform pg_advisory_xact_lock(hashtextextended(to_char(p_date,'YYYY-MM'),0));
    v_month:=trim(to_char(p_date,'Month'));
    select id into v_period from public.collection_periods where deleted_at is null and month=v_month and year=extract(year from p_date)::integer order by created_at limit 1;
    if v_period is null then insert into public.collection_periods(name,month,year) values(v_month||' '||extract(year from p_date)::integer,v_month,extract(year from p_date)::integer) returning id into v_period; end if;
  elsif not exists(select 1 from public.collection_periods where id=v_period and deleted_at is null) then raise exception 'Collection period not found'; end if;
  select * into v_row from public.route_collection_dates where schedule_id=p_schedule_id and pickup_on=p_date and deleted_at is null for update;
  if found then
    if v_row.collection_period_id<>v_period then raise exception 'This route date already belongs to another collection period'; end if;
    update public.route_collection_dates set published=true,updated_at=now() where id=v_row.id returning * into v_row;
  else
    insert into public.route_collection_dates(schedule_id,collection_period_id,pickup_on,published,created_by)
      values(p_schedule_id,v_period,p_date,true,auth.uid()) returning * into v_row;
  end if;
  return to_jsonb(v_row);
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_reschedule_collection(p_stop_id uuid, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_stop public.driver_run_stops%rowtype; v_ship public.shipments%rowtype; v_period uuid; v_month text; v_old_date date;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or private.admin_workspace_region() in ('UK','Ireland'),false) then raise exception 'Operations access required'; end if;
  if p_date is null or p_date<current_date then raise exception 'Choose today or a future date'; end if;
  select * into v_stop from public.driver_run_stops where id=p_stop_id and stop_type='collection' for update;
  if not found or v_stop.status='completed' then raise exception 'This collection cannot be rescheduled'; end if;
  select * into v_ship from public.shipments where id=v_stop.shipment_id and deleted_at is null for update;
  if not found or lower(coalesce(v_ship.status,'')) not in ('pending','confirmed','booking confirmed') or lower(coalesce(v_ship.collection_status,''))='collected' then raise exception 'Collection is no longer open'; end if;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then perform private.assert_regional_shipment(v_ship.id); end if;
  select run_date into v_old_date from public.driver_runs where id=v_stop.run_id;
  if p_date=v_old_date then raise exception 'Choose another collection date'; end if;
  if exists(select 1 from public.driver_run_stops st join public.driver_runs r on r.id=st.run_id where st.shipment_id=v_ship.id and st.id<>v_stop.id and st.status not in ('failed','completed') and r.status in ('planned','active') and r.run_date>=current_date) then raise exception 'Collection is already assigned to another run'; end if;
  v_month := trim(to_char(p_date,'Month'));
  select id into v_period from public.collection_periods where deleted_at is null and month=v_month and year=extract(year from p_date)::integer order by created_at limit 1;
  if v_period is null then insert into public.collection_periods(name,month,year) values(v_month||' '||extract(year from p_date)::integer,v_month,extract(year from p_date)::integer) returning id into v_period; end if;
  update public.driver_run_stops set status='failed',failure_reason=coalesce(failure_reason,'other'),failure_note=concat_ws(' — ',failure_note,'Rescheduled to '||p_date),updated_at=now() where id=v_stop.id;
  update public.shipments set assigned_driver_id=null,driver_status=null,collection_run_id=null,collection_period_id=v_period,
    metadata=jsonb_set(coalesce(metadata,'{}'),'{collection}',(coalesce(metadata->'collection','{}')-'dateId'-'plannedRunId')||jsonb_build_object('date',public.schedule_date_text(p_date),'periodId',v_period,'rescheduledAt',now()),true),updated_at=now() where id=v_ship.id;
  update public.collection_slots set dispatch_start=null,dispatch_end=null,dispatch_set_at=null,customer_accepted_at=null where shipment_id=v_ship.id;
  update public.notifications set is_read=true where type='missed_collection' and related_id=v_stop.id;
  insert into public.shipment_events(shipment_id,event_type,actor_id,details) values(v_ship.id,'collection_rescheduled',auth.uid(),jsonb_build_object('previousStopId',v_stop.id,'date',p_date));
  return jsonb_build_object('id',v_ship.id,'date',p_date);
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_plan_collection_run(p_driver_id uuid, p_date date, p_route text, p_shipment_ids uuid[], p_run_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_run public.driver_runs%rowtype; v_ship public.shipments%rowtype; v_id uuid; v_order integer; v_stop public.driver_run_stops%rowtype; v_region text:=private.admin_workspace_region();
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or v_region in ('UK','Ireland'),false) then raise exception 'Operations access required'; end if;
  if p_date is null or p_date<current_date or nullif(trim(p_route),'') is null then raise exception 'Choose a route and a date today or later'; end if;
  if coalesce(array_length(p_shipment_ids,1),0)=0 then raise exception 'Select customers for this run'; end if;
  if v_region in ('UK','Ireland') and not exists(select 1 from public.collection_schedules
    where route=trim(p_route) and deleted_at is null and approved is distinct from false and private.collection_business_region(country)=v_region for share) then
    raise exception 'Route unavailable in your workspace' using errcode='42501';
  end if;
  if v_region in ('UK','Ireland') and not exists(select 1 from public.profiles
    where id=p_driver_id and role='driver' and coalesce(staff_active,true) and not coalesce(on_leave,false) and coalesce(driver_type,'both')<>'delivery') then
    raise exception 'Choose an active collection driver';
  end if;
  if not exists(select 1 from public.profiles where id=p_driver_id and (role='driver' or is_admin or role in ('admin','logistics'))) then raise exception 'Choose an eligible driver'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_driver_id::text||p_date::text,0));
  if p_run_id is not null then
    select * into v_run from public.driver_runs where id=p_run_id for update;
    if not found or v_run.driver_id<>p_driver_id or v_run.run_date<>p_date then raise exception 'Run details changed; refresh and try again'; end if;
  else
    select * into v_run from public.driver_runs where driver_id=p_driver_id and run_date=p_date for update;
    if not found then insert into public.driver_runs(driver_id,run_date,status,run_type,route_name,created_by)
      values(p_driver_id,p_date,'planned','pickup',trim(p_route),auth.uid()) returning * into v_run; end if;
  end if;
  if v_run.status in ('completed','cancelled') then raise exception 'This run is closed. Reinstate it before adding customers'; end if;
  if v_run.run_type='delivery' then raise exception 'Choose a collection run'; end if;
  if v_region in ('UK','Ireland') and (
     (v_run.route_name is distinct from trim(p_route) and not exists(select 1 from public.collection_schedules
        where route=v_run.route_name and deleted_at is null and private.collection_business_region(country)=v_region))
     or exists(select 1 from public.driver_run_stops st join public.shipments s on s.id=st.shipment_id
       where st.run_id=v_run.id and private.shipment_workspace_region(s) is distinct from v_region)
  ) then raise exception 'Run unavailable in your workspace' using errcode='42501'; end if;
  update public.driver_runs set route_name=trim(p_route),updated_at=now() where id=v_run.id;
  select coalesce(max(stop_order),0) into v_order from public.driver_run_stops where run_id=v_run.id;
  for v_id in select distinct x from unnest(p_shipment_ids) x order by x loop
    select * into v_ship from public.shipments where id=v_id and deleted_at is null for update;
    if not found or lower(coalesce(v_ship.collection_status,''))='collected' or lower(coalesce(v_ship.status,'')) not in ('pending','confirmed','booking confirmed') then raise exception 'A selected shipment is no longer awaiting collection'; end if;
    if v_region in ('UK','Ireland') then
      perform private.assert_regional_shipment(v_id);
      if v_ship.collection_schedule_id is not null and not exists(select 1 from public.collection_schedules
        where id=v_ship.collection_schedule_id and route=trim(p_route)) then
        raise exception 'The selected shipment already has a different collection route';
      end if;
    end if;
    if exists(select 1 from public.driver_run_stops s join public.driver_runs r on r.id=s.run_id where s.shipment_id=v_id and s.run_id<>v_run.id and s.status not in ('completed','failed') and r.status in ('planned','active')) then raise exception 'This customer is already on another active run. Reschedule the collection first'; end if;
    select * into v_stop from public.driver_run_stops where run_id=v_run.id and shipment_id=v_id;
    if found then
      if v_stop.status='failed' then raise exception 'Reschedule failed collections to another run date'; end if;
      continue;
    end if;
    v_order := v_order+1;
    insert into public.driver_run_stops(run_id,shipment_id,stop_order,stop_type,status,address,latitude,longitude,recipient_name)
      values(v_run.id,v_id,v_order,'collection','planned',coalesce(v_ship.metadata->'sender'->>'address',v_ship.origin),v_ship.pickup_latitude,v_ship.pickup_longitude,
        coalesce(v_ship.metadata->'sender'->>'name',trim(coalesce(v_ship.metadata->'sender'->>'firstName','')||' '||coalesce(v_ship.metadata->'sender'->>'lastName',''))));
    update public.shipments set assigned_driver_id=p_driver_id,driver_status='planned',metadata=jsonb_set(coalesce(metadata,'{}'),'{collection}',
      coalesce(metadata->'collection','{}')||jsonb_build_object('date',public.schedule_date_text(p_date),'plannedRunId',v_run.id),true),updated_at=now() where id=v_id;
  end loop;
  return v_run.id;
end $function$
;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.profiles
    where id=auth.uid() and coalesce(staff_active,true) AND is_admin = true
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.is_full_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.profiles
    where id=auth.uid() and coalesce(staff_active,true)
      and (is_admin = true or lower(coalesce(role, '')) = 'admin')
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_operations_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(select 1 from public.profiles where id=auth.uid() and coalesce(staff_active,true) and (is_admin=true or lower(coalesce(role,'')) in ('admin','logistics')))
$function$
;

CREATE OR REPLACE FUNCTION public.is_finance_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(select 1 from public.profiles where id=auth.uid() and coalesce(staff_active,true) and (is_admin=true or lower(coalesce(role,'')) in ('admin','finance')))
$function$
;

CREATE OR REPLACE FUNCTION public.is_dispatch_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(
    select 1 from public.profiles
    where id=auth.uid() and coalesce(staff_active,true)
      and (is_admin = true or lower(coalesce(role, '')) in ('admin', 'logistics', 'dispatcher'))
  )
$function$
;

CREATE OR REPLACE FUNCTION public.is_staff_member()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.profiles
    where id=auth.uid() and coalesce(staff_active,true)
      and (is_admin = true
           or lower(coalesce(role, '')) in ('admin', 'finance', 'logistics', 'dispatcher', 'driver', 'staff'))
  );
$function$
;
create function private.is_regional_staff_account()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.regional_admin_accounts where user_id=auth.uid());
$$;
revoke all on function private.is_regional_staff_account() from public,anon;
grant execute on function private.is_regional_staff_account() to authenticated;

-- Dedicated regional accounts use scoped APIs. Restrictive policies override
-- legacy customer policies, including guest rows with no linked user.
do $$
declare v_table text;
begin
  foreach v_table in array array['shipments','payments','custom_quotes','driver_runs','driver_run_stops',
    'customer_requests','support_tickets','receipts','driver_invoices','payment_proofs','shipment_events','customers'] loop
    if exists(select 1 from pg_class where oid=to_regclass('public.'||v_table) and relrowsecurity) then
      execute format('create policy "Regional staff use workspace APIs" on public.%I as restrictive for all to authenticated using (not (select private.is_regional_staff_account())) with check (not (select private.is_regional_staff_account()))',v_table);
    end if;
  end loop;
end $$;

-- Keep guest receipt links usable by their existing UUID while preventing
-- enumeration through PostgREST. Linked receipts keep the normal owner policy.
drop policy if exists "Allow guest payment view" on public.payments;
drop policy if exists "Allow guest receipt view" on public.receipts;
drop policy if exists "Users can view their own receipts" on public.receipts;
drop policy if exists custom_quotes_select on public.custom_quotes;
alter view public.issued_invoice_lines set (security_invoker=true);

create function private.guest_receipt_by_id(p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select to_jsonb(r) from public.receipts r
  where r.id=p_id and r.user_id is null and not private.is_regional_staff_account();
$$;
create function public.guest_receipt_by_id(p_id uuid)
returns jsonb language sql stable security invoker set search_path=''
return private.guest_receipt_by_id(p_id);
revoke all on function private.guest_receipt_by_id(uuid),public.guest_receipt_by_id(uuid) from public;
grant execute on function private.guest_receipt_by_id(uuid),public.guest_receipt_by_id(uuid) to anon,authenticated;

drop policy if exists "Allow users to view their uploaded images" on storage.objects;
create policy "Quote attachments are private to the uploader and admins" on storage.objects
for select to authenticated using (
  bucket_id='custom-quotes' and (owner_id=(select auth.uid())::text or public.is_operations_admin())
);
create policy "Regional staff use workspace APIs for proofs" on storage.objects
as restrictive for select to authenticated using (
  bucket_id not in ('custom-quotes','driver-proofs','payment-proofs')
  or not (select private.is_regional_staff_account())
);

insert into private.staff_first_responses(kind,record_id,actor_id,responded_at)
select distinct on (q.id) 'quote',q.id,p.id,a.created_at
from public.custom_quotes q join public.audit_logs a on a.entity_id=q.id and a.entity_type='CUSTOM_QUOTE'
left join public.profiles p on p.id=a.user_id
where a.action in ('QUOTE_APPROVE','QUOTE_REJECT','QUOTE_REQUEST_INFO') and a.user_id is not null and a.created_at>=q.created_at
order by q.id,a.created_at,a.id
on conflict do nothing;

CREATE OR REPLACE FUNCTION private.collection_group_status(p_run_id uuid, p_status text, p_apply boolean DEFAULT false, p_expected_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_ids uuid[]; v_total integer; v_changed integer:=0; v_route text;
begin
 if auth.uid() is null or not coalesce(public.is_operations_admin() or private.admin_workspace_region() in ('UK','Ireland'),false) or not exists(select 1 from public.profiles where id=auth.uid() and staff_active is distinct from false) then
  raise exception 'Operations admin access required' using errcode='42501';
 end if;
 if p_status not in ('At Warehouse','In Transit','Arrived in Zimbabwe') or p_status is null then raise exception 'Choose a supported group status'; end if;
 select route into v_route from public.collection_runs where id=p_run_id for update;
 if not found then raise exception 'Collection group not found'; end if;
 perform 1 from public.shipments where collection_run_id=p_run_id and deleted_at is null order by id for update;
 if private.admin_workspace_region() in ('UK','Ireland') and (
   not exists(select 1 from public.collection_runs where id=p_run_id and deleted_at is null
     and private.collection_business_region(country)=private.admin_workspace_region())
   or exists(select 1 from public.shipments s where s.collection_run_id=p_run_id and s.deleted_at is null
     and private.shipment_workspace_region(s) is distinct from private.admin_workspace_region())
 ) then raise exception 'Collection group unavailable in your workspace' using errcode='42501'; end if;
 select count(*),coalesce(array_agg(id order by id) filter(where
  case p_status
   when 'At Warehouse' then lower(btrim(coalesce(status,'')))='collected' or
    (lower(btrim(coalesce(status,''))) in ('pending','confirmed','booking confirmed') and
      (collected_at is not null or lower(coalesce(collection_status,''))='collected' or lower(coalesce(driver_status,''))='collected'))
   when 'In Transit' then lower(btrim(coalesce(status,'')))='at warehouse'
   when 'Arrived in Zimbabwe' then lower(btrim(coalesce(status,'')))='in transit'
   else false end),'{}'::uuid[])
 into v_total,v_ids from public.shipments where collection_run_id=p_run_id and deleted_at is null;
 if p_apply then
  if p_expected_ids is null or v_ids is distinct from array(select distinct x from unnest(p_expected_ids) x order by x) then
   raise exception 'The group changed. Preview it again before updating.' using errcode='40001';
  end if;
  update public.shipments set status=p_status,updated_at=now() where id=any(v_ids);
  get diagnostics v_changed=row_count;
  if v_changed>0 then
   insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
   values(auth.uid(),'COLLECTION_GROUP_STATUS','COLLECTION_RUN',p_run_id,jsonb_build_object('route',v_route,'status',p_status,'changed',v_changed,'shipment_ids',v_ids));
  end if;
 end if;
 return jsonb_build_object('route',v_route,'status',p_status,'eligible',cardinality(v_ids),'skipped',v_total-cardinality(v_ids),'ids',v_ids,'changed',v_changed);
end $function$
;


create function private.notify_regional_work()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_kind text; v_region text;
begin
  v_kind:=case tg_table_name when 'shipments' then 'booking' when 'custom_quotes' then 'quote'
    when 'customer_requests' then 'enquiry' else 'support' end;
  select q.region into v_region from private.customer_work_queue() q where kind=v_kind and id=new.id;
  if v_region is not null then
    insert into public.notifications(user_id,title,message,type,related_id,is_read)
    select a.user_id,'New '||v_kind,'Open your regional workspace to review this request.',
      'regional_'||v_kind,new.id,false
    from private.regional_admin_accounts a join public.profiles p on p.id=a.user_id
    where a.region=v_region and p.role='customer' and not coalesce(p.is_admin,false) and coalesce(p.staff_active,true);
  end if;
  return new;
end $$;
revoke all on function private.notify_regional_work() from public,anon,authenticated;
create trigger regional_booking_notice after insert on public.shipments for each row execute function private.notify_regional_work();
create trigger regional_quote_notice after insert on public.custom_quotes for each row execute function private.notify_regional_work();
create trigger regional_enquiry_notice after insert on public.customer_requests for each row execute function private.notify_regional_work();
create trigger regional_support_notice after insert on public.support_tickets for each row execute function private.notify_regional_work();

notify pgrst,'reload schema';
