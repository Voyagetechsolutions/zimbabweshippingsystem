create table private.site_maintenance (
  singleton boolean primary key default true check (singleton),
  owner_id uuid references auth.users(id) on delete set null,
  enabled boolean not null default false,
  message text not null default '',
  resume_at timestamptz,
  changed_at timestamptz not null default now()
);
insert into private.site_maintenance(owner_id) values ((
  select id from auth.users where lower(email) = 'voyagetechsolutions@gmail.com' and email_confirmed_at is not null
));
create table private.maintenance_history (
  id bigint generated always as identity primary key, actor_id uuid not null,
  enabled boolean not null, message text not null, resume_at timestamptz,
  changed_at timestamptz not null default now()
);
create function private.maintenance_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('enabled',enabled and owner_id is not null,'owner',coalesce(owner_id=auth.uid(),false),
    'message',message,'resumeAt',resume_at) from private.site_maintenance;
$$;
create function public.maintenance_status() returns jsonb language sql stable set search_path = '' as $$
  select private.maintenance_status();
$$;
create function private.set_maintenance(p_enabled boolean,p_message text,p_resume_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update private.site_maintenance set enabled=p_enabled,message=left(coalesce(p_message,''),300),
    resume_at=case when p_enabled then p_resume_at end,changed_at=now()
    where owner_id=auth.uid();
  if not found then raise exception 'Maintenance owner access required' using errcode='42501'; end if;
  insert into private.maintenance_history(actor_id,enabled,message,resume_at)
    select auth.uid(),enabled,message,resume_at from private.site_maintenance;
  return private.maintenance_status();
end;
$$;
create function public.set_maintenance(p_enabled boolean,p_message text,p_resume_at timestamptz)
returns jsonb language sql set search_path = '' as $$ select private.set_maintenance(p_enabled,p_message,p_resume_at); $$;
create function private.maintenance_open() returns boolean language sql stable security definer set search_path = '' as $$
  select not enabled or owner_id is null or coalesce(owner_id=auth.uid(),false) from private.site_maintenance;
$$;
create function private.check_maintenance_request() returns void language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated')
    and coalesce(current_setting('request.path',true),'') <> '/rpc/maintenance_status'
    and not private.maintenance_open() then
    raise sqlstate 'PT503' using message='Scheduled maintenance. Try again when the service reopens.';
  end if;
end;
$$;
-- Refuse to overwrite a separately configured Data API hook.
do $$
begin
  if exists (select 1 from pg_db_role_setting s, unnest(s.setconfig) opt
    where s.setrole='authenticator'::regrole and opt like 'pgrst.db_pre_request=%') then
    raise exception 'Integrate the maintenance check with the existing Data API hook before applying this migration';
  end if;
end;
$$;
alter role authenticator set pgrst.db_pre_request = 'private.check_maintenance_request';
notify pgrst,'reload config';
-- Object API and Postgres Changes subscriptions use row policies outside PostgREST.
do $$
declare relation record;
begin
  for relation in select distinct schemaname,tablename from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'
    union select 'storage','objects'
  loop
    if to_regclass(format('%I.%I',relation.schemaname,relation.tablename)) is not null then
      execute format('create policy site_maintenance_gate on %I.%I as restrictive for all to anon,authenticated using ((select private.maintenance_open())) with check ((select private.maintenance_open()))',relation.schemaname,relation.tablename);
    end if;
  end loop;
end;
$$;
revoke all on function private.maintenance_status(),private.maintenance_open(),private.check_maintenance_request(),public.maintenance_status() from public;
grant usage on schema private to anon,authenticated,service_role;
grant execute on function private.maintenance_status(),private.maintenance_open(),private.check_maintenance_request(),public.maintenance_status() to anon,authenticated;
grant execute on function private.check_maintenance_request() to service_role;
revoke all on function private.set_maintenance(boolean,text,timestamptz),public.set_maintenance(boolean,text,timestamptz) from public;
grant execute on function private.set_maintenance(boolean,text,timestamptz),public.set_maintenance(boolean,text,timestamptz) to authenticated;

create table private.legal_acceptances (
  subject_id uuid not null, subject_kind text not null check(subject_kind in ('account','booking')),
  document text not null check(document in ('terms','privacy')), version text not null,
  channel text not null, recorded_at timestamptz not null default now(),
  primary key(subject_kind,subject_id,document,version)
);
create function private.current_legal_version() returns text language sql immutable set search_path = '' as $$ select '2026-12-18'; $$;
create function private.booking_legal(p_document text,p_accept boolean,p_channel text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_document not in ('terms','privacy','both') or p_channel not in ('website','customer_app') then
    raise exception 'Authenticated legal acknowledgement required' using errcode='42501';
  end if;
  if p_accept then
    insert into private.legal_acceptances(subject_id,subject_kind,document,version,channel)
    select auth.uid(),'account',doc,private.current_legal_version(),p_channel
    from unnest(array['terms','privacy']) doc where p_document in ('both',doc) on conflict do nothing;
  end if;
  return (select count(*) from private.legal_acceptances where subject_id=auth.uid() and subject_kind='account'
    and p_document in ('both',document) and version=private.current_legal_version())=case when p_document='both' then 2 else 1 end;
end;
$$;
create function public.booking_legal(p_document text,p_accept boolean,p_channel text)
returns boolean language sql set search_path = '' as $$ select private.booking_legal(p_document,p_accept,p_channel); $$;
revoke all on function private.booking_legal(text,boolean,text),public.booking_legal(text,boolean,text) from public;
grant execute on function private.booking_legal(text,boolean,text),public.booking_legal(text,boolean,text) to authenticated;
create function private.record_guest_booking_legal() returns trigger language plpgsql security definer set search_path = '' as $$
declare ack jsonb:=new.metadata->'legalAcknowledgement';
begin
  if ack->>'version'=private.current_legal_version() and new.metadata->>'source' in ('website_booking','staff_manual_booking') then
    insert into private.legal_acceptances(subject_id,subject_kind,document,version,channel)
    select new.id,'booking',d,private.current_legal_version(),new.metadata->>'source' from unnest(array['terms','privacy']) d
    where ack->d='true'::jsonb on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger record_guest_booking_legal after insert on public.shipments for each row execute function private.record_guest_booking_legal();

create table private.loyalty_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  card_token uuid unique not null default gen_random_uuid(),
  joined_at timestamptz not null default now(), walkthrough_seen_at timestamptz
);
create table private.loyalty_scans (
  shipment_id uuid primary key, stop_id uuid not null, member_id uuid not null references private.loyalty_members on delete cascade,
  driver_id uuid not null, scanned_at timestamptz not null default now()
);
create table private.loyalty_activity (
  shipment_id uuid primary key, member_id uuid not null references private.loyalty_members on delete cascade,
  kind text not null check (kind in ('stamp','redeemed','carried')),
  amount numeric(12,2) not null default 0, currency text,
  prepaid boolean not null default false, refunded_at timestamptz, refund_reference text,
  voided_at timestamptz, happened_at timestamptz not null default clock_timestamp()
);
create index loyalty_activity_member on private.loyalty_activity(member_id,happened_at desc);
create index loyalty_scans_member on private.loyalty_scans(member_id);
create function private.loyalty_progress(p_member uuid) returns integer language sql stable set search_path = '' as $$
  select least(5,count(*)::integer) from private.loyalty_activity
  where member_id=p_member and kind='stamp' and voided_at is null
    and happened_at > coalesce((select max(happened_at) from private.loyalty_activity
      where member_id=p_member and kind='redeemed' and voided_at is null),'-infinity'::timestamptz);
$$;
create function private.loyalty_card(p_action text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare card private.loyalty_members%rowtype; progress integer;
begin
  if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then
    raise exception 'Sign in with a verified account to use loyalty' using errcode='42501';
  end if;
  if exists(select 1 from public.profiles where id=auth.uid() and (coalesce(is_admin,false) or lower(coalesce(role,'customer'))<>'customer')) then
    raise exception 'A customer account is required' using errcode='42501';
  end if;
  if p_action='join' then insert into private.loyalty_members(user_id) values(auth.uid()) on conflict do nothing; end if;
  if p_action='seen' then update private.loyalty_members set walkthrough_seen_at=coalesce(walkthrough_seen_at,now()) where user_id=auth.uid(); end if;
  select * into card from private.loyalty_members where user_id=auth.uid();
  if not found then return jsonb_build_object('joined',false); end if;
  progress:=private.loyalty_progress(card.user_id);
  return jsonb_build_object('joined',true,'qr','zs-loyalty:'||card.card_token,'seen',card.walkthrough_seen_at is not null,
    'stamps',progress,'ready',progress=5,'history',coalesce((select jsonb_agg(row_data order by happened_at desc) from (
      select jsonb_build_object('date',a.happened_at,'kind',a.kind,'reference',s.tracking_number,'amount',a.amount,
        'currency',a.currency,'reversed',a.voided_at is not null,'refundPending',a.prepaid and a.refunded_at is null) row_data,a.happened_at
      from private.loyalty_activity a left join public.shipments s on s.id=a.shipment_id
      where a.member_id=card.user_id order by a.happened_at desc limit 30
    ) history),'[]'::jsonb));
end;
$$;
create function public.loyalty_card(p_action text default 'read') returns jsonb language sql set search_path = '' as $$ select private.loyalty_card(p_action); $$;

create function private.loyalty_discount(p_booking_items jsonb,p_invoice_items jsonb) returns numeric
language sql stable set search_path = '' as $$
  with base as (
    select lower(trim(x->>'description')) as label, sum(public.invoice_numeric(x->>'quantity')*public.invoice_numeric(x->>'unitPrice')) total
    from jsonb_array_elements(case when jsonb_typeof(p_booking_items)='array' then p_booking_items else '[]'::jsonb end) x
    where exists(select 1 from public.catalogue_items c where lower(trim(c.label))=lower(trim(x->>'description')))
    group by 1
  ), final as (
    select lower(trim(x->>'description')) as label,sum(public.invoice_numeric(x->>'quantity')*public.invoice_numeric(x->>'unitPrice')) total
    from jsonb_array_elements(case when jsonb_typeof(p_invoice_items)='array' then p_invoice_items else '[]'::jsonb end) x group by 1
  )
  select round(coalesce(sum(least(base.total,final.total)),0)*0.20,2) from base join final using(label);
$$;
create function private.loyalty_prepaid(p_shipment_id uuid,p_invoice jsonb) returns boolean
language sql stable set search_path = '' as $$
  with entry as (select p_invoice->'payments'->0 as payment,public.invoice_paid_amount(p_invoice) as paid)
  select coalesce((select paid>0 and paid=public.invoice_total(p_invoice)
      and jsonb_array_length(coalesce(p_invoice->'payments','[]'::jsonb))=1
      and nullif(trim(payment->>'method'),'') is not null and lower(payment->>'method') not like '%cash%'
      and (exists (select 1 from public.profiles p where p.id::text=payment->>'recordedBy'
          and p.staff_active is distinct from false and (p.is_admin or lower(p.role) in ('admin','finance')))
        or exists (select 1 from public.payments pay where pay.shipment_id=p_shipment_id and pay.amount=paid
          and pay.currency::text=p_invoice->>'currency' and lower(pay.payment_status::text) in ('completed','verified','paid')
          and pay.transaction_id::text=nullif(payment->>'reference','')))
    from entry),false);
$$;
create function private.loyalty_shipment_customer(shipment public.shipments) returns uuid language sql stable set search_path = '' as $$
  select coalesce(shipment.user_id,(
    select u.id from public.customers c join auth.users u on u.id=c.profile_id
    where c.id=shipment.customer_id and u.email_confirmed_at is not null
      and lower(trim(u.email))=lower(trim(shipment.metadata->'sender'->>'email'))
  ));
$$;
create function private.loyalty_scan(p_stop_id uuid,p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare stop public.driver_run_stops%rowtype; shipment public.shipments%rowtype; scan private.loyalty_scans%rowtype; member uuid; invoice jsonb; ready boolean;
begin
  select s.* into stop from public.driver_run_stops s join public.driver_runs r on r.id=s.run_id
  join public.profiles p on p.id=r.driver_id and p.staff_active
  where s.id=p_stop_id and s.stop_type='collection' and s.status not in ('completed','cancelled') and p.id=auth.uid() for update of s;
  if not found then raise exception 'An assigned, open collection is required' using errcode='42501'; end if;
  select * into shipment from public.shipments where id=stop.shipment_id and deleted_at is null;
  member:=private.loyalty_shipment_customer(shipment);
  if p_code is not null then
    if length(p_code)>60 then raise exception 'Scan a Zimbabwe Shipping loyalty card'; end if;
    if member is null or not exists(select 1 from private.loyalty_members
      where user_id=member and 'zs-loyalty:'||card_token=p_code) then
      raise exception 'This card does not match the registered customer on this shipment';
    end if;
    insert into private.loyalty_scans(shipment_id,stop_id,member_id,driver_id) values(shipment.id,stop.id,member,auth.uid())
    on conflict(shipment_id) do update set stop_id=excluded.stop_id,driver_id=excluded.driver_id
      where loyalty_scans.member_id=excluded.member_id;
  end if;
  select * into scan from private.loyalty_scans where shipment_id=shipment.id and member_id=member;
  if not found then return jsonb_build_object('scanned',false); end if;
  ready:=private.loyalty_progress(scan.member_id)=5;
  invoice:=shipment.metadata->'invoice';
  return jsonb_build_object('scanned',true,'ready',ready,'paidBefore',public.invoice_paid_amount(invoice),'prepaidEligible',private.loyalty_prepaid(shipment.id,invoice),'discount',case when ready and coalesce(public.invoice_numeric(invoice->>'discount'),0)=0
    then private.loyalty_discount(invoice->'items',invoice->'items') else 0 end);
end;
$$;
create function public.loyalty_scan(p_stop_id uuid,p_code text default null) returns jsonb language sql set search_path = '' as $$ select private.loyalty_scan(p_stop_id,p_code); $$;
create function private.validate_loyalty_redemption() returns trigger language plpgsql security definer set search_path = '' as $$
declare req jsonb:=new.request_payload; previous jsonb:=req->'expectedInvoice'; member uuid;
  amount numeric; paid_before numeric; paid_now numeric; total numeric;
begin
  if req->'loyaltyRedeem' is distinct from 'true'::jsonb then return new; end if;
  select scan.member_id into member from private.loyalty_scans scan join public.shipments sh on sh.id=scan.shipment_id
    where scan.shipment_id=new.shipment_id and private.loyalty_shipment_customer(sh)=scan.member_id;
  perform 1 from private.loyalty_members where user_id=member for update;
  if not found or not new.confirmed or private.loyalty_progress(member)<>5 then
    raise exception 'This shipment no longer has a loyalty reward available. Review the latest card and total.';
  end if;
  amount:=private.loyalty_discount(previous->'items',req->'items');
  if amount<=0 or public.invoice_numeric(previous->>'discount')<>0 or public.invoice_numeric(req->>'discount')<>amount
     or public.invoice_numeric(new.invoice_snapshot->>'discount')<>amount then
    raise exception 'The loyalty discount changed or another promotion applies. Review the current shipping charges.';
  end if;
  paid_before:=public.invoice_paid_amount(previous);
  paid_now:=public.invoice_numeric(req->>'amountPaid');
  total:=public.invoice_total(new.invoice_snapshot);
  if ((paid_before=0 and paid_now=total and lower(btrim(req->>'paymentMethod')) in ('cash','cash on collection'))
      or (paid_now=0 and private.loyalty_prepaid(new.shipment_id,previous) and paid_before>total
          and public.invoice_total(req||'{"discount":0}'::jsonb)=paid_before
          and previous->>'currency'=new.invoice_snapshot->>'currency')) is not true then
    raise exception 'Pay the entire discounted total in cash at collection, or use a verified single full advance payment.';
  end if;
  return new;
end;
$$;
create trigger validate_loyalty_redemption before insert on public.collection_submission_receipts
for each row execute function private.validate_loyalty_redemption();

create function private.post_loyalty_collection() returns trigger language plpgsql security definer set search_path = '' as $$
declare member uuid; req jsonb; stamp_count integer; prepaid boolean; value numeric;
begin
  select scan.member_id into member from private.loyalty_scans scan join public.shipments sh on sh.id=scan.shipment_id
    where scan.shipment_id=new.shipment_id and private.loyalty_shipment_customer(sh)=scan.member_id;
  perform 1 from private.loyalty_members where user_id=member for update;
  if not found then return new; end if;
  select request_payload into req from public.collection_submission_receipts where id=new.financial_receipt_id;
  stamp_count:=private.loyalty_progress(member);
  prepaid:=coalesce(req->'loyaltyRedeem'='true'::jsonb and public.invoice_paid_amount(req->'expectedInvoice')>0,false);
  value:=case when prepaid then public.invoice_paid_amount(req->'expectedInvoice')-public.invoice_total(new.invoice_snapshot)
    when req->'loyaltyRedeem'='true'::jsonb then public.invoice_numeric(req->>'discount') else 0 end;
  insert into private.loyalty_activity(shipment_id,member_id,kind,amount,currency,prepaid)
  values(new.shipment_id,member,case when req->'loyaltyRedeem'='true'::jsonb then 'redeemed'
      when stamp_count=5 then 'carried' else 'stamp' end,value,new.invoice_snapshot->>'currency',prepaid)
  on conflict(shipment_id) do nothing;
  return new;
end;
$$;
create trigger post_loyalty_collection after insert on public.collection_completion_receipts
for each row execute function private.post_loyalty_collection();
create function private.require_loyalty_completion() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.request_payload->'loyaltyRedeem'='true'::jsonb and not exists(
    select 1 from public.collection_completion_receipts c join private.loyalty_activity a on a.shipment_id=c.shipment_id
    where c.financial_receipt_id=new.id and a.kind='redeemed'
  ) then raise exception 'Apply the loyalty reward with Complete collection'; end if;
  return null;
end;
$$;
create constraint trigger require_loyalty_completion after insert on public.collection_submission_receipts
  deferrable initially deferred for each row execute function private.require_loyalty_completion();
create function private.void_loyalty_stamp() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.deleted_at is not null and old.deleted_at is null) or
     (lower(new.status::text) in ('cancelled','canceled','refunded') and new.status is distinct from old.status) then
    update private.loyalty_activity set voided_at=now() where shipment_id=new.id and kind='stamp' and voided_at is null;
  end if;
  return new;
end;
$$;
create trigger void_loyalty_stamp after update of status,deleted_at on public.shipments for each row execute function private.void_loyalty_stamp();

create function private.loyalty_admin(p_search text,p_offset integer) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare region text:=private.staff_workspace_role();
begin
  if auth.uid() is null or region is null or region not in ('Company','UK','Ireland') then
    raise exception 'Loyalty administration requires admin workspace access' using errcode='42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(customer)) from (
    select p.id,p.full_name,u.email,m.joined_at,case when m.user_id is not null then private.loyalty_progress(p.id) else 0 end as stamps,
      (select count(*) from private.loyalty_activity a where a.member_id=p.id and a.kind='redeemed') as rewards,
      coalesce((select jsonb_agg(jsonb_build_object('shipmentId',a.shipment_id,'reference',s.tracking_number,'amount',a.amount,'currency',a.currency))
        from private.loyalty_activity a join public.shipments s on s.id=a.shipment_id where a.member_id=p.id and a.prepaid and a.refunded_at is null
        and region='Company'),'[]'::jsonb) as pending_refunds
    from auth.users u join public.profiles p on p.id=u.id left join private.loyalty_members m on m.user_id=p.id
    where lower(coalesce(p.role,'customer'))='customer' and not coalesce(p.is_admin,false)
      and (region='Company' or exists(select 1 from public.shipments s where s.user_id=p.id and s.deleted_at is null
        and private.shipment_workspace_region(s)=region))
      and (coalesce(p_search,'')='' or strpos(lower(coalesce(p.full_name,'')||' '||coalesce(u.email,'')),lower(p_search))>0)
    union all
    select c.id,c.full_name,c.email,null::timestamptz,0,0::bigint,'[]'::jsonb
    from public.customers c where c.profile_id is null
      and (region='Company' or exists(select 1 from public.shipments s where s.customer_id=c.id and s.deleted_at is null and private.shipment_workspace_region(s)=region))
      and (coalesce(p_search,'')='' or strpos(lower(coalesce(c.full_name,'')||' '||coalesce(c.email,'')),lower(p_search))>0)
    order by full_name nulls last,email,id limit 50 offset greatest(coalesce(p_offset,0),0)
  ) customer),'[]'::jsonb);
end;
$$;
create function public.loyalty_admin(p_search text default '',p_offset integer default 0) returns jsonb
language sql stable set search_path = '' as $$ select private.loyalty_admin(p_search,p_offset); $$;
create function private.loyalty_record_refund(p_shipment_id uuid,p_reference text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.staff_workspace_role() is distinct from 'Company' then
    raise exception 'Company admin access required' using errcode='42501';
  end if;
  if char_length(trim(coalesce(p_reference,''))) not between 3 and 160 then raise exception 'Enter the payment provider refund reference'; end if;
  update private.loyalty_activity set refunded_at=now(),refund_reference=trim(p_reference)
    where shipment_id=p_shipment_id and prepaid and refunded_at is null;
  if not found then raise exception 'No pending loyalty refund for this shipment'; end if;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
  values(auth.uid(),'LOYALTY_REFUND_RECORDED','SHIPMENT',p_shipment_id,jsonb_build_object('reference',trim(p_reference)));
end;
$$;
create function public.loyalty_record_refund(p_shipment_id uuid,p_reference text) returns void
language sql set search_path = '' as $$ select private.loyalty_record_refund(p_shipment_id,p_reference); $$;
revoke all on function private.loyalty_card(text),public.loyalty_card(text),private.loyalty_scan(uuid,text),public.loyalty_scan(uuid,text),
  private.loyalty_admin(text,integer),public.loyalty_admin(text,integer),private.loyalty_record_refund(uuid,text),public.loyalty_record_refund(uuid,text) from public;
grant execute on function private.loyalty_card(text),public.loyalty_card(text),private.loyalty_scan(uuid,text),public.loyalty_scan(uuid,text),
  private.loyalty_admin(text,integer),public.loyalty_admin(text,integer),private.loyalty_record_refund(uuid,text),public.loyalty_record_refund(uuid,text) to authenticated;
revoke all on function private.current_legal_version(),private.record_guest_booking_legal(),private.loyalty_progress(uuid),
  private.loyalty_discount(jsonb,jsonb),private.loyalty_prepaid(uuid,jsonb),private.loyalty_shipment_customer(public.shipments),private.validate_loyalty_redemption(),private.post_loyalty_collection(),
  private.require_loyalty_completion(),private.void_loyalty_stamp() from public,anon,authenticated;
alter table private.site_maintenance enable row level security;
alter table private.maintenance_history enable row level security;
alter table private.legal_acceptances enable row level security;
alter table private.loyalty_members enable row level security;
alter table private.loyalty_scans enable row level security;
alter table private.loyalty_activity enable row level security;
revoke all on private.site_maintenance,private.maintenance_history,private.legal_acceptances,private.loyalty_members,private.loyalty_scans,private.loyalty_activity from public,anon,authenticated;
notify pgrst,'reload schema';
