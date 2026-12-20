create table private.loyalty_launch (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into private.loyalty_launch default values;
alter table private.loyalty_launch enable row level security;
revoke all on private.loyalty_launch from public, anon, authenticated;

create function private.loyalty_launch_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from private.loyalty_launch), false);
$$;
create function public.loyalty_program_available() returns boolean
language sql stable set search_path = '' as $$ select private.loyalty_launch_enabled(); $$;
revoke all on function private.loyalty_launch_enabled(), public.loyalty_program_available() from public;
grant execute on function private.loyalty_launch_enabled(), public.loyalty_program_available() to anon, authenticated;

create or replace function private.loyalty_card(p_action text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare card private.loyalty_members%rowtype; progress integer;
begin
  if not private.loyalty_launch_enabled() then raise exception 'Loyalty Program is coming soon.'; end if;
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

create or replace function private.loyalty_scan(p_stop_id uuid,p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare stop public.driver_run_stops%rowtype; shipment public.shipments%rowtype; scan private.loyalty_scans%rowtype; member uuid; invoice jsonb; ready boolean;
begin
  if not private.loyalty_launch_enabled() then return jsonb_build_object('scanned',false,'enabled',false); end if;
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

create or replace function private.validate_loyalty_redemption() returns trigger language plpgsql security definer set search_path = '' as $$
declare req jsonb:=new.request_payload; previous jsonb:=req->'expectedInvoice'; member uuid;
  amount numeric; paid_before numeric; paid_now numeric; total numeric;
begin
  if req->'loyaltyRedeem'='true'::jsonb and not private.loyalty_launch_enabled() then
    raise exception 'Loyalty Program is coming soon. Review the total without applying a loyalty reward.';
  end if;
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

create or replace function private.post_loyalty_collection() returns trigger language plpgsql security definer set search_path = '' as $$
declare member uuid; req jsonb; stamp_count integer; prepaid boolean; value numeric;
begin
  if not private.loyalty_launch_enabled() then return new; end if;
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

notify pgrst, 'reload schema';
