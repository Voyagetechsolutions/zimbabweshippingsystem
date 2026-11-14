-- Staging first. No historical invoice, payment, or collection amount is backfilled.
begin;
create table if not exists public.collection_submission_receipts (
 id uuid primary key default gen_random_uuid(), actor_id uuid not null references public.profiles(id),
 submission_key text not null check(length(submission_key) between 1 and 200),
 stop_id uuid not null references public.driver_run_stops(id), shipment_id uuid not null references public.shipments(id),
 request_hash text not null, request_payload jsonb not null, invoice_snapshot jsonb not null, booking_snapshot jsonb not null,
 response jsonb not null, confirmed boolean not null, created_at timestamptz not null default now(),
 unique(actor_id,submission_key),unique(submission_key)
);
create index if not exists collection_submission_stop_idx on public.collection_submission_receipts(stop_id,created_at desc);
create table if not exists public.collection_completion_receipts (
 id uuid primary key default gen_random_uuid(), stop_id uuid not null unique references public.driver_run_stops(id),
 financial_receipt_id uuid not null references public.collection_submission_receipts(id),
 shipment_id uuid not null references public.shipments(id), driver_id uuid not null references public.profiles(id),
 invoice_snapshot jsonb not null, booking_snapshot jsonb not null, created_at timestamptz not null default now()
);
create table if not exists public.collection_payment_keys (
 actor_id uuid not null references public.profiles(id), payment_key text not null,
 shipment_id uuid not null references public.shipments(id), stop_id uuid references public.driver_run_stops(id),
 amount numeric(14,2) not null check(amount>0 and amount::text not in ('NaN','Infinity','-Infinity')),
 currency text not null check(currency in ('GBP','EUR','USD')), method text not null,
 financial_receipt_id uuid not null references public.collection_submission_receipts(id),
 created_at timestamptz not null default now(), primary key(payment_key)
);
create index if not exists collection_payment_shipment_idx on public.collection_payment_keys(shipment_id);
create table if not exists public.collection_zero_price_approvals (
 id uuid primary key default gen_random_uuid(),stop_id uuid not null references public.driver_run_stops(id),
 item_id text not null,description text not null,quantity numeric not null check(quantity>0 and quantity::text not in ('NaN','Infinity','-Infinity')),
 reason text not null check(length(trim(reason))>=8), approved_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
create index if not exists collection_zero_stop_idx on public.collection_zero_price_approvals(stop_id,item_id);
create table if not exists public.collection_sync_attempts (
 actor_id uuid not null references public.profiles(id),submission_key text not null,stop_id uuid not null references public.driver_run_stops(id),
 state text not null check(state in ('pending','failed')),error_code text,error_message text,request_payload jsonb,
 reported_at timestamptz not null default now(),primary key(actor_id,submission_key)
);
create index if not exists collection_sync_stop_idx on public.collection_sync_attempts(stop_id);
create or replace function private.collection_office_access() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=(select auth.uid()) and staff_active and (is_admin or lower(role) in ('admin','finance','logistics')));
$$;
revoke all on function private.collection_office_access() from public,anon;
grant execute on function private.collection_office_access() to authenticated;

-- Clients may read permitted evidence; all writes go through narrowly authorized RPCs.
do $$ declare t text; begin foreach t in array array['collection_submission_receipts','collection_completion_receipts','collection_payment_keys','collection_zero_price_approvals','collection_sync_attempts'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('drop policy if exists collection_office_read on public.%I',t);
 execute format('create policy collection_office_read on public.%I for select to authenticated using ((select private.collection_office_access()))',t);
 end loop; end $$;
drop policy if exists collection_driver_receipts on public.collection_submission_receipts;
create policy collection_driver_receipts on public.collection_submission_receipts for select to authenticated using(actor_id=(select auth.uid()));
drop policy if exists collection_driver_completion on public.collection_completion_receipts;
create policy collection_driver_completion on public.collection_completion_receipts for select to authenticated using(driver_id=(select auth.uid()));
drop policy if exists collection_driver_zero_approvals on public.collection_zero_price_approvals;
create policy collection_driver_zero_approvals on public.collection_zero_price_approvals for select to authenticated using(exists(select 1 from public.driver_run_stops s join public.driver_runs r on r.id=s.run_id where s.id=stop_id and r.driver_id=(select auth.uid())));
create or replace function private.collection_evidence_immutable() returns trigger language plpgsql set search_path='' as $$ begin raise exception 'Collection evidence is permanent. Record an audited correction instead.'; end $$;
revoke all on function private.collection_evidence_immutable() from public,anon,authenticated;
do $$ declare t text; begin foreach t in array array['collection_submission_receipts','collection_completion_receipts','collection_payment_keys','collection_zero_price_approvals'] loop
 execute format('drop trigger if exists collection_evidence_immutable on public.%I',t);
 execute format('create trigger collection_evidence_immutable before update or delete on public.%I for each row execute function private.collection_evidence_immutable()',t);
end loop; end $$;
-- Include all financial values and receipt identities, but not editable contact/office notes.
create or replace function private.collection_financial_snapshot(inv jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('invoiceNumber',inv->'invoiceNumber','deletedAt',inv->'deletedAt','items',inv->'items','discount',coalesce(inv->'discount','0'::jsonb),'taxRate',coalesce(inv->'taxRate','0'::jsonb),'currency',inv->'currency','payments',coalesce(inv->'payments','[]'::jsonb));
$$;
revoke all on function private.collection_financial_snapshot(jsonb) from public,anon,authenticated;
-- Keep the original permission checks, calculations, invoice synchronization, and legacy idempotency.
do $$ begin if to_regprocedure('private.save_driver_collection_legacy(uuid,text,jsonb)') is null then
 alter function public.save_driver_collection(uuid,text,jsonb) set schema private;
 alter function private.save_driver_collection(uuid,text,jsonb) rename to save_driver_collection_legacy;
 end if; end $$;
revoke all on function private.save_driver_collection_legacy(uuid,text,jsonb) from public,anon,authenticated;
create or replace function private.save_driver_collection_checked(p_stop_id uuid,p_submission_id text,p_invoice jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s public.driver_run_stops%rowtype; sh public.shipments%rowtype; old public.collection_submission_receipts%rowtype;
 rid uuid:=gen_random_uuid(); item jsonb; idx integer:=0; qty numeric; price numeric; subtotal numeric:=0; discount numeric; taxrate numeric; total numeric; paid numeric;
 result jsonb; inv jsonb; approvals jsonb:='[]'; approval public.collection_zero_price_approvals%rowtype; hash text:=md5(p_invoice::text);
begin
 if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and staff_active and (is_admin or lower(role) in ('driver','admin','finance','logistics'))) then raise exception 'Active staff access required' using errcode='42501'; end if;
 if nullif(trim(p_submission_id),'') is null or length(p_submission_id)>200 then raise exception 'Submission identifier required'; end if;
 select * into s from driver_run_stops where id=p_stop_id for update;
 if not found or s.stop_type is distinct from 'collection' then raise exception 'Collection stop required'; end if;
 if not (is_operations_admin() or is_finance_staff()) and not exists(select 1 from driver_runs where id=s.run_id and driver_id=auth.uid()) then raise exception 'Stop is not assigned to you' using errcode='42501'; end if;
 select * into sh from shipments where id=s.shipment_id and deleted_at is null for update;
 if not found then raise exception 'Shipment not found'; end if;
 select * into old from collection_submission_receipts where actor_id=auth.uid() and submission_key=p_submission_id;
 if found then
  if old.stop_id<>p_stop_id or old.request_payload is distinct from p_invoice then raise exception 'Submission key already belongs to different collection details'; end if;
  return old.response||jsonb_build_object('alreadySaved',true);
 end if;
 if p_invoice ? 'expectedInvoice' and coalesce(sh.metadata->'invoice','null') is distinct from p_invoice->'expectedInvoice' then raise exception 'The office changed the invoice. Reopen and review the latest invoice before saving.'; end if;
 if jsonb_typeof(p_invoice->'items') is distinct from 'array' or jsonb_array_length(p_invoice->'items')=0 then raise exception 'Add at least one item'; end if;
 for item in select value from jsonb_array_elements(p_invoice->'items') loop
  if nullif(trim(item->>'unitPrice'),'') is null or nullif(trim(item->>'quantity'),'') is null then raise exception 'Item % needs a quantity and unit price',idx+1; end if;
  qty:=(item->>'quantity')::numeric; price:=(item->>'unitPrice')::numeric;
  if qty<=0 or price<0 or qty::text in ('NaN','Infinity','-Infinity') or price::text in ('NaN','Infinity','-Infinity') or price<>round(price,2) or nullif(trim(item->>'description'),'') is null then raise exception 'Item % has invalid description, quantity or price',idx+1; end if;
  if price=0 then
   select * into approval from collection_zero_price_approvals where stop_id=s.id and item_id=coalesce(nullif(item->>'itemId',''),'booking-line-'||idx) and quantity=qty and description=trim(item->>'description') order by created_at desc limit 1;
   if not found then raise exception 'Item % is priced at zero. Ask the office to authorize a reason or enter its charge.',idx+1; end if;
   approvals:=approvals||jsonb_build_array(to_jsonb(approval));
  end if;
  subtotal:=subtotal+qty*price; idx:=idx+1;
 end loop;
 discount:=coalesce((p_invoice->>'discount')::numeric,0); taxrate:=coalesce((p_invoice->>'taxRate')::numeric,0); paid:=coalesce((p_invoice->>'amountPaid')::numeric,0);
 if discount<0 or discount>round(subtotal,2) or taxrate<0 or taxrate>100 or paid<0 or discount::text in ('NaN','Infinity','-Infinity') or taxrate::text in ('NaN','Infinity','-Infinity') or paid::text in ('NaN','Infinity','-Infinity') or discount<>round(discount,2) or paid<>round(paid,2) then raise exception 'Invalid discount, tax or payment'; end if;
 total:=round(subtotal,2)-discount+round((round(subtotal,2)-discount)*taxrate/100,2);
 if p_invoice ? 'confirmedTotal' and (p_invoice->>'confirmedTotal')::numeric is distinct from total then raise exception 'The confirmed total does not match the server total'; end if;
 if p_invoice->>'validationVersion'='2' and coalesce((p_invoice->>'confirm')::boolean,false) and (coalesce((p_invoice->>'quantitiesConfirmed')::boolean,false) is not true or coalesce((p_invoice->>'totalConfirmed')::boolean,false) is not true or not(p_invoice ? 'confirmedTotal')) then raise exception 'Confirm the quantities and final total before submitting'; end if;
 result:=private.save_driver_collection_legacy(p_stop_id,p_submission_id,p_invoice);
 inv:=result->'invoice';
 result:=result||jsonb_build_object('receiptId',rid,'serverConfirmedAt',now());
 insert into collection_submission_receipts(id,actor_id,submission_key,stop_id,shipment_id,request_hash,request_payload,invoice_snapshot,booking_snapshot,response,confirmed)
 values(rid,auth.uid(),p_submission_id,s.id,sh.id,hash,p_invoice,inv,coalesce(sh.metadata->'driverCollection'->'bookingInvoice',sh.metadata->'invoice','{}'),result,coalesce((p_invoice->>'confirm')::boolean,false));
 if paid>0 and not coalesce((result->>'alreadySaved')::boolean,false) then
  insert into collection_payment_keys(actor_id,payment_key,shipment_id,stop_id,amount,currency,method,financial_receipt_id)
  values(auth.uid(),p_submission_id,sh.id,s.id,paid,inv->>'currency',p_invoice->>'paymentMethod',rid);
 end if;
 update shipments set metadata=jsonb_set(coalesce(metadata,'{}'),'{driverCollection}',coalesce(metadata->'driverCollection','{}')||jsonb_build_object('financialReceiptId',rid,'zeroPriceApprovals',approvals)) where id=sh.id;
 insert into audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'COLLECTION_FINANCIAL_RECEIPT','SHIPMENT',sh.id,jsonb_build_object('receiptId',rid,'stopId',s.id,'submissionId',p_submission_id,'total',total,'cashReceived',paid,'zeroPriceApprovals',approvals));
 return result;
end $$;
revoke all on function private.save_driver_collection_checked(uuid,text,jsonb) from public,anon;
grant execute on function private.save_driver_collection_checked(uuid,text,jsonb) to authenticated;
create or replace function public.save_driver_collection(p_stop_id uuid,p_submission_id text,p_invoice jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.save_driver_collection_checked(p_stop_id,p_submission_id,p_invoice); $$;
revoke all on function public.save_driver_collection(uuid,text,jsonb) from public,anon;
grant execute on function public.save_driver_collection(uuid,text,jsonb) to authenticated;
-- This guard covers every RPC/direct update that completes a collection stop.
create or replace function private.require_collection_receipt() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare sh shipments%rowtype; f collection_submission_receipts%rowtype; rid uuid:=gen_random_uuid();begin
 if new.stop_type<>'collection' or new.status<>'completed' or (tg_op='UPDATE' and old.status='completed') then return new; end if;
 if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and staff_active and (is_admin or lower(role) in ('driver','admin','logistics'))) or not exists(select 1 from driver_runs where id=new.run_id and driver_id=auth.uid()) then raise exception 'Assigned active driver access required before completion' using errcode='42501'; end if;
 select * into sh from shipments where id=new.shipment_id for update;
 select * into f from collection_submission_receipts where stop_id=new.id and confirmed and private.collection_financial_snapshot(invoice_snapshot)=private.collection_financial_snapshot(sh.metadata->'invoice') order by created_at desc limit 1;
 if not found or sh.metadata->'driverCollection'->>'stopId' is distinct from new.id::text or sh.metadata->'invoice'->>'driverConfirmedAt' is null then raise exception 'A confirmed collection financial receipt is required before completion'; end if;
 insert into collection_completion_receipts(id,stop_id,financial_receipt_id,shipment_id,driver_id,invoice_snapshot,booking_snapshot)
 values(rid,new.id,f.id,sh.id,(select driver_id from driver_runs where id=new.run_id),f.invoice_snapshot,f.booking_snapshot);
 update shipments set metadata=coalesce(metadata,'{}')||jsonb_build_object('collectionReceipt',jsonb_build_object('id',rid,'financialReceiptId',f.id,'confirmedAt',now())) where id=sh.id;
 insert into audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'COLLECTION_COMPLETION_RECEIPT','SHIPMENT',sh.id,jsonb_build_object('receiptId',rid,'financialReceiptId',f.id,'stopId',new.id));
 return new;
end $$;
revoke all on function private.require_collection_receipt() from public,anon,authenticated;
drop trigger if exists require_collection_receipt on public.driver_run_stops;
create trigger require_collection_receipt before insert or update of status on public.driver_run_stops for each row execute function private.require_collection_receipt();
create or replace function private.submit_driver_collection_v2(p_stop_id uuid,p_submission_id text,p_invoice jsonb,p_complete boolean,p_details_confirmed boolean,p_notes text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s driver_run_stops%rowtype; r jsonb; done jsonb; cid uuid; begin
 if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and staff_active and (is_admin or lower(role) in ('driver','admin','logistics','finance'))) then raise exception 'Active staff access required' using errcode='42501'; end if;
 select * into s from driver_run_stops where id=p_stop_id for update;
 if not found then raise exception 'Stop not found'; end if;
 if p_complete and not exists(select 1 from driver_runs where id=s.run_id and driver_id=auth.uid()) then raise exception 'Stop is not assigned to you' using errcode='42501'; end if;
 if p_invoice->>'validationVersion' is distinct from '2' or not(p_invoice ? 'expectedInvoice') then raise exception 'Use the updated collection app and review the latest invoice'; end if;
 if p_complete and (p_details_confirmed is distinct from true or coalesce((p_invoice->>'confirm')::boolean,false) is not true) then raise exception 'Confirm collection details and the invoice first'; end if;
 if s.status='completed' then
  select response into r from collection_submission_receipts where actor_id=auth.uid() and submission_key=p_submission_id and stop_id=s.id and request_payload=p_invoice;
  select id into cid from collection_completion_receipts where stop_id=s.id;
  if r is null or cid is null then raise exception 'This completed collection needs office review; it has no matching permanent receipt'; end if;
  return r||jsonb_build_object('completionReceiptId',cid,'collectionCompletion',jsonb_build_object('status','Collected','alreadyCompleted',true,'receiptId',cid));
 end if;
 r:=private.save_driver_collection_checked(p_stop_id,p_submission_id,p_invoice);
 if p_complete then
  done:=public.complete_driver_pickup(p_stop_id,p_details_confirmed,p_notes);
  select id into cid from collection_completion_receipts where stop_id=s.id;
  if cid is null then raise exception 'Collection receipt was not saved'; end if;
  r:=r||jsonb_build_object('completionReceiptId',cid,'collectionCompletion',done||jsonb_build_object('receiptId',cid));
 end if;
 return r;
end $$;
revoke all on function private.submit_driver_collection_v2(uuid,text,jsonb,boolean,boolean,text) from public,anon;
grant execute on function private.submit_driver_collection_v2(uuid,text,jsonb,boolean,boolean,text) to authenticated;
create or replace function public.submit_driver_collection_v2(p_stop_id uuid,p_submission_id text,p_invoice jsonb,p_complete boolean default false,p_details_confirmed boolean default false,p_notes text default null)
returns jsonb language sql security invoker set search_path='' as $$ select private.submit_driver_collection_v2(p_stop_id,p_submission_id,p_invoice,p_complete,p_details_confirmed,p_notes); $$;
revoke all on function public.submit_driver_collection_v2(uuid,text,jsonb,boolean,boolean,text) from public,anon;
grant execute on function public.submit_driver_collection_v2(uuid,text,jsonb,boolean,boolean,text) to authenticated;
create or replace function public.finish_driver_collection(p_stop_id uuid,p_submission_id text,p_invoice jsonb,p_details_confirmed boolean,p_notes text default null)
returns jsonb language sql security invoker set search_path='' as $$ select result||jsonb_build_object('completionReceiptId',(select id from public.collection_completion_receipts where stop_id=p_stop_id)) from private.finish_driver_collection(p_stop_id,p_submission_id,p_invoice,p_details_confirmed,p_notes) as t(result); $$;

create table if not exists public.collection_invoice_changes (
 id uuid primary key default gen_random_uuid(),shipment_id uuid not null references public.shipments(id),
 actor_id uuid references public.profiles(id),before_invoice jsonb,after_invoice jsonb,created_at timestamptz not null default now()
);
create index if not exists collection_changes_shipment_idx on public.collection_invoice_changes(shipment_id,created_at desc);
alter table public.collection_invoice_changes enable row level security;
revoke all on public.collection_invoice_changes from anon,authenticated;
grant select on public.collection_invoice_changes to authenticated;
drop policy if exists collection_office_changes on public.collection_invoice_changes;
create policy collection_office_changes on public.collection_invoice_changes for select to authenticated using((select private.collection_office_access()));
drop trigger if exists collection_evidence_immutable on public.collection_invoice_changes;
create trigger collection_evidence_immutable before update or delete on public.collection_invoice_changes for each row execute function private.collection_evidence_immutable();
create or replace function private.audit_collection_invoice_change() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$begin
 if private.collection_financial_snapshot(old.metadata->'invoice') is distinct from private.collection_financial_snapshot(new.metadata->'invoice') then
 insert into collection_invoice_changes(shipment_id,actor_id,before_invoice,after_invoice) values(new.id,auth.uid(),old.metadata->'invoice',new.metadata->'invoice');
 end if; return new; end $$;
revoke all on function private.audit_collection_invoice_change() from public,anon,authenticated;
drop trigger if exists audit_collection_invoice_change on public.shipments;
create trigger audit_collection_invoice_change after update of metadata on public.shipments for each row execute function private.audit_collection_invoice_change();
create or replace function private.approve_collection_zero_price(p_stop_id uuid,p_item_id text,p_description text,p_quantity numeric,p_reason text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare rid uuid;begin
 if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and staff_active and (is_admin or lower(role) in ('admin','finance'))) then raise exception 'Admin or finance approval required' using errcode='42501'; end if;
 if nullif(trim(p_item_id),'') is null or nullif(trim(p_description),'') is null or p_quantity is null or p_quantity<=0 or p_quantity::text in ('NaN','Infinity','-Infinity') or coalesce(length(trim(p_reason)),0)<8 then raise exception 'Enter the item, quantity and a clear authorized reason'; end if;
 if not exists(select 1 from driver_run_stops where id=p_stop_id and stop_type='collection') then raise exception 'Collection stop required'; end if;
 insert into collection_zero_price_approvals(stop_id,item_id,description,quantity,reason,approved_by) values(p_stop_id,p_item_id,trim(p_description),p_quantity,trim(p_reason),auth.uid()) returning id into rid;
 insert into audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'ZERO_COLLECTION_PRICE_APPROVED','COLLECTION_STOP',p_stop_id,jsonb_build_object('approvalId',rid,'itemId',p_item_id,'quantity',p_quantity,'description',p_description,'reason',p_reason));
 return rid;end $$;
revoke all on function private.approve_collection_zero_price(uuid,text,text,numeric,text) from public,anon;
grant execute on function private.approve_collection_zero_price(uuid,text,text,numeric,text) to authenticated;
create or replace function public.approve_collection_zero_price(p_stop_id uuid,p_item_id text,p_description text,p_quantity numeric,p_reason text) returns uuid language sql security invoker set search_path='' as $$ select private.approve_collection_zero_price(p_stop_id,p_item_id,p_description,p_quantity,p_reason); $$;
revoke all on function public.approve_collection_zero_price(uuid,text,text,numeric,text) from public,anon;
grant execute on function public.approve_collection_zero_price(uuid,text,text,numeric,text) to authenticated;
create or replace function private.report_collection_sync(p_stop_id uuid,p_submission_id text,p_state text,p_error_code text,p_error_message text,p_request jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$begin
 if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and staff_active and (is_admin or lower(role) in ('driver','admin','finance','logistics'))) or not exists(select 1 from driver_run_stops s join driver_runs r on r.id=s.run_id where s.id=p_stop_id and r.driver_id=auth.uid()) then raise exception 'Assigned active driver access required' using errcode='42501'; end if;
 if p_request is not null and (jsonb_typeof(p_request)<>'object' or octet_length(p_request::text)>100000) then raise exception 'Invalid device report'; end if;
 if exists(select 1 from collection_sync_attempts where actor_id=auth.uid() and submission_key=p_submission_id and stop_id<>p_stop_id) then raise exception 'Device report identifier belongs to another stop'; end if;
 if p_state not in ('pending','failed') or nullif(trim(p_submission_id),'') is null or length(p_submission_id)>200 then raise exception 'Invalid sync status'; end if;
 insert into collection_sync_attempts(actor_id,submission_key,stop_id,state,error_code,error_message,request_payload) values(auth.uid(),p_submission_id,p_stop_id,p_state,left(p_error_code,30),left(p_error_message,500),jsonb_build_object('items',p_request->'items','currency',p_request->'currency','discount',p_request->'discount','taxRate',p_request->'taxRate','amountPaid',p_request->'amountPaid','paymentMethod',p_request->'paymentMethod'))
 on conflict(actor_id,submission_key) do update set state=excluded.state,error_code=excluded.error_code,error_message=excluded.error_message,request_payload=excluded.request_payload,reported_at=now(),resolved_review_id=null;
 end $$;
revoke all on function private.report_collection_sync(uuid,text,text,text,text,jsonb) from public,anon;
grant execute on function private.report_collection_sync(uuid,text,text,text,text,jsonb) to authenticated;
create or replace function public.report_collection_sync(p_stop_id uuid,p_submission_id text,p_state text,p_error_code text default null,p_error_message text default null,p_request jsonb default null) returns void language sql security invoker set search_path='' as $$ select private.report_collection_sync(p_stop_id,p_submission_id,p_state,p_error_code,p_error_message,p_request); $$;
revoke all on function public.report_collection_sync(uuid,text,text,text,text,jsonb) from public,anon;
grant execute on function public.report_collection_sync(uuid,text,text,text,text,jsonb) to authenticated;

create or replace function private.collection_charge_snapshot(inv jsonb) returns jsonb language sql immutable set search_path='' as $$select private.collection_financial_snapshot(inv)-'payments';$$;
revoke all on function private.collection_charge_snapshot(jsonb) from public,anon,authenticated;
create table if not exists public.collection_office_reviews (
 id uuid primary key default gen_random_uuid(),stop_id uuid not null references public.driver_run_stops(id),
 reviewer_id uuid not null references public.profiles(id),invoice_snapshot jsonb not null,evidence text not null check(length(trim(evidence))>=12),created_at timestamptz not null default now()
);
alter table public.collection_sync_attempts add column if not exists resolved_review_id uuid references public.collection_office_reviews(id);
create index if not exists collection_sync_review_idx on public.collection_sync_attempts(resolved_review_id);
create index if not exists collection_office_review_stop_idx on public.collection_office_reviews(stop_id,created_at desc);
alter table public.collection_office_reviews enable row level security;
revoke all on public.collection_office_reviews from anon,authenticated;grant select on public.collection_office_reviews to authenticated;
drop policy if exists collection_office_review_read on public.collection_office_reviews;
create policy collection_office_review_read on public.collection_office_reviews for select to authenticated using((select private.collection_office_access()));
drop trigger if exists collection_evidence_immutable on public.collection_office_reviews;
create trigger collection_evidence_immutable before update or delete on public.collection_office_reviews for each row execute function private.collection_evidence_immutable();
create or replace function private.confirm_collection_office_review(p_stop_id uuid,p_expected_invoice jsonb,p_evidence text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare s driver_run_stops%rowtype; sh shipments%rowtype; item jsonb; idx integer:=0; rid uuid;begin
 if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and staff_active and (is_admin or lower(role) in ('admin','finance'))) then raise exception 'Admin or finance confirmation required' using errcode='42501'; end if;
 if coalesce(length(trim(p_evidence)),0)<12 then raise exception 'Describe the evidence used to confirm these prices'; end if;
 select * into s from driver_run_stops where id=p_stop_id for update;
 if not found or s.stop_type<>'collection' or s.status<>'completed' then raise exception 'A completed collection is required'; end if;
 select * into sh from shipments where id=s.shipment_id and deleted_at is null for update;
 if not found or (sh.metadata->'invoice') is distinct from p_expected_invoice then raise exception 'Invoice changed; refresh and review it again'; end if;
 if p_expected_invoice->>'deletedAt' is not null or nullif(trim(p_expected_invoice->>'invoiceNumber'),'') is null or jsonb_typeof(p_expected_invoice->'items') is distinct from 'array' or jsonb_array_length(p_expected_invoice->'items')=0 then raise exception 'Raise and check the invoice first'; end if;
 for item in select value from jsonb_array_elements(p_expected_invoice->'items') loop
  if nullif(item->>'unitPrice','') is null or nullif(item->>'quantity','') is null or (item->>'quantity')::numeric<=0 or (item->>'unitPrice')::numeric<0 or (item->>'unitPrice')::numeric::text in ('NaN','Infinity','-Infinity') or (item->>'quantity')::numeric::text in ('NaN','Infinity','-Infinity') then raise exception 'Enter valid quantities and prices first'; end if;
  if (item->>'unitPrice')::numeric=0 and not exists(select 1 from collection_zero_price_approvals where stop_id=s.id and item_id=coalesce(item->>'itemId','booking-line-'||idx) and description=item->>'description' and quantity=(item->>'quantity')::numeric) then raise exception 'Authorize a reason for every zero-priced item first'; end if;
  idx:=idx+1;
 end loop;
 insert into collection_office_reviews(stop_id,reviewer_id,invoice_snapshot,evidence) values(s.id,auth.uid(),p_expected_invoice,trim(p_evidence)) returning id into rid;
 update collection_sync_attempts set resolved_review_id=rid where stop_id=s.id and resolved_review_id is null;
 insert into audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'COLLECTION_OFFICE_REVIEW','SHIPMENT',sh.id,jsonb_build_object('reviewId',rid,'stopId',s.id,'evidence',p_evidence,'invoiceSnapshot',p_expected_invoice));
 return rid;end $$;
revoke all on function private.confirm_collection_office_review(uuid,jsonb,text) from public,anon;
grant execute on function private.confirm_collection_office_review(uuid,jsonb,text) to authenticated;
create or replace function public.confirm_collection_office_review(p_stop_id uuid,p_expected_invoice jsonb,p_evidence text) returns uuid language sql security invoker set search_path='' as $$select private.confirm_collection_office_review(p_stop_id,p_expected_invoice,p_evidence);$$;
revoke all on function public.confirm_collection_office_review(uuid,jsonb,text) from public,anon;
grant execute on function public.confirm_collection_office_review(uuid,jsonb,text) to authenticated;

create or replace function private.collection_invoice_total(inv jsonb) returns numeric language sql immutable set search_path='' as $$
 select greatest(0,round(public.invoice_subtotal(inv),2)-public.invoice_numeric(inv->>'discount'))
   + round(greatest(0,round(public.invoice_subtotal(inv),2)-public.invoice_numeric(inv->>'discount'))*greatest(0,public.invoice_numeric(inv->>'taxRate'))/100,2);
$$;
revoke all on function private.collection_invoice_total(jsonb) from public,anon,authenticated;

create or replace function private.collection_reconciliation(p_from date,p_to date,p_limit integer,p_offset integer) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb;begin
 if auth.uid() is null or not private.collection_office_access() then raise exception 'Office financial access required' using errcode='42501'; end if;
 with rows as (
 select s.id as stop_id,s.shipment_id,s.status,r.run_date,r.route_name,r.driver_id,p.full_name as driver_name,sh.tracking_number,
 coalesce(sh.metadata->'sender'->>'fullName',sh.metadata->'sender'->>'name',sh.metadata->'senderDetails'->>'name','Customer') as customer,
 sh.metadata->'invoice' as current_invoice,coalesce(cr.invoice_snapshot,sh.metadata->'driverCollection') as driver_snapshot,
 coalesce(cr.booking_snapshot,sh.metadata->'driverCollection'->'bookingInvoice') as booking_snapshot,
 sh.metadata->'driverCollection' as legacy_collection,cr.id as receipt_id,cr.created_at as receipt_at,
 (select to_jsonb(v) from collection_office_reviews v where v.stop_id=s.id and private.collection_charge_snapshot(v.invoice_snapshot)=private.collection_charge_snapshot(sh.metadata->'invoice') order by v.created_at desc limit 1) as office_review,
 private.collection_invoice_total(sh.metadata->'invoice') as total,public.invoice_paid_amount(sh.metadata->'invoice') as received,
 greatest(0,private.collection_invoice_total(sh.metadata->'invoice')-public.invoice_paid_amount(sh.metadata->'invoice')) as balance,
 coalesce(sh.metadata->'invoice'->>'currency',sh.metadata->'pricing'->>'currency','GBP') as currency,
 sh.metadata->'driverCollection' is null as missing_driver_prices,
 cr.id is null as missing_permanent_receipt,
 exists(select 1 from jsonb_array_elements(case when jsonb_typeof(sh.metadata->'invoice'->'items')='array' then sh.metadata->'invoice'->'items' else '[]' end) with ordinality x(item,idx)
 where public.invoice_numeric(x.item->>'unitPrice')<=0 and not exists(select 1 from collection_zero_price_approvals a where a.stop_id=s.id and a.item_id=coalesce(x.item->>'itemId','booking-line-'||(x.idx-1)) and a.description=x.item->>'description' and a.quantity=coalesce(public.invoice_numeric(x.item->>'quantity'),1))) as unapproved_zero_prices,
 cr.id is not null and private.collection_charge_snapshot(cr.invoice_snapshot) is distinct from private.collection_charge_snapshot(sh.metadata->'invoice') as changed_after_collection,
 (select coalesce(jsonb_agg(to_jsonb(a) order by a.reported_at desc),'[]') from collection_sync_attempts a where a.stop_id=s.id and a.resolved_review_id is null and not exists(select 1 from collection_submission_receipts f where f.actor_id=a.actor_id and f.submission_key=a.submission_key)) as sync_attempts,
 (select coalesce(jsonb_agg(to_jsonb(a) order by a.reported_at desc),'[]') from collection_sync_attempts a where a.stop_id=s.id) as sync_history,
 (select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at desc),'[]') from (select * from collection_invoice_changes where shipment_id=sh.id order by created_at desc limit 20)c) as invoice_history,
 (select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc),'[]') from collection_zero_price_approvals a where a.stop_id=s.id) as zero_approvals,
 (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from (select action,details,created_at from audit_logs where entity_id=sh.id or entity_id=s.id order by created_at desc limit 20)a) as audit_history
 from driver_run_stops s join driver_runs r on r.id=s.run_id join shipments sh on sh.id=s.shipment_id
 left join profiles p on p.id=r.driver_id left join collection_completion_receipts cr on cr.stop_id=s.id
 where s.stop_type='collection' and sh.deleted_at is null and (p_from is null or r.run_date>=p_from) and (p_to is null or r.run_date<=p_to)
 ), flagged as (select rows.*,status='completed' and ((not missing_driver_prices and not missing_permanent_receipt and not changed_after_collection) or office_review is not null) and not unapproved_zero_prices and jsonb_array_length(sync_attempts)=0 as verified from rows)
 select jsonb_build_object('total',(select count(*) from flagged),'completed',(select count(*) from flagged where status='completed'),'verified',(select count(*) from flagged where verified),
 'needsReview',(select count(*) from flagged where (status='completed' and not verified) or jsonb_array_length(sync_attempts)>0),
 'rows',coalesce((select jsonb_agg(to_jsonb(page)) from (select * from flagged order by run_date desc,stop_id limit greatest(1,least(coalesce(p_limit,200),1000)) offset greatest(coalesce(p_offset,0),0))page),'[]')) into result;
 return result;end $$;
revoke all on function private.collection_reconciliation(date,date,integer,integer) from public,anon;
grant execute on function private.collection_reconciliation(date,date,integer,integer) to authenticated;
create or replace function public.collection_reconciliation(p_from date default null,p_to date default null,p_limit integer default 200,p_offset integer default 0) returns jsonb language sql security invoker set search_path='' as $$ select private.collection_reconciliation(p_from,p_to,p_limit,p_offset); $$;
revoke all on function public.collection_reconciliation(date,date,integer,integer) from public,anon;
grant execute on function public.collection_reconciliation(date,date,integer,integer) to authenticated;


-- Deferred so the normal RPC can update the shipment then its stop in one transaction.
-- An older endpoint cannot commit Collected/a handover while leaving the stop/receipt missing.
create or replace function private.require_shipment_collection_receipt() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare check_receipt boolean;begin
 check_receipt:= (lower(coalesce(new.status,''))='collected' and (tg_op='INSERT' or lower(coalesce(old.status,''))<>'collected'))
 or (lower(coalesce(new.collection_status,''))='collected' and (tg_op='INSERT' or lower(coalesce(old.collection_status,''))<>'collected'))
 or (new.metadata->'collectionHandover'->>'confirmedAt' is not null and (tg_op='INSERT' or old.metadata->'collectionHandover'->>'confirmedAt' is distinct from new.metadata->'collectionHandover'->>'confirmedAt'));
 if check_receipt and not exists(select 1 from collection_completion_receipts c join driver_run_stops s on s.id=c.stop_id where c.shipment_id=new.id and s.shipment_id=new.id and s.status='completed') then raise exception 'A completed collection and permanent receipt are required before a shipment can be marked collected'; end if;
 return null;end $$;
revoke all on function private.require_shipment_collection_receipt() from public,anon,authenticated;
drop trigger if exists require_shipment_collection_receipt on public.shipments;
create constraint trigger require_shipment_collection_receipt after insert or update on public.shipments deferrable initially deferred for each row execute function private.require_shipment_collection_receipt();
create index if not exists collection_completion_shipment_idx on public.collection_completion_receipts(shipment_id,created_at desc);


-- Applies to all newly written invoice payments, including office entry forms.
-- Historical JSON is retained; no amounts or receipt identifiers are backfilled.
create table if not exists public.invoice_payment_identifiers (
 payment_id text primary key,shipment_id uuid not null references public.shipments(id),original_entry jsonb not null,
 actor_id uuid references public.profiles(id),created_at timestamptz not null default now()
);
create index if not exists invoice_payment_identifier_ship_idx on public.invoice_payment_identifiers(shipment_id);
alter table public.invoice_payment_identifiers enable row level security;
revoke all on public.invoice_payment_identifiers from anon,authenticated;grant select on public.invoice_payment_identifiers to authenticated;
drop policy if exists office_payment_identifier_read on public.invoice_payment_identifiers;
create policy office_payment_identifier_read on public.invoice_payment_identifiers for select to authenticated using((select private.collection_office_access()));
drop trigger if exists collection_evidence_immutable on public.invoice_payment_identifiers;
create trigger collection_evidence_immutable before update or delete on public.invoice_payment_identifiers for each row execute function private.collection_evidence_immutable();
create or replace function private.enforce_invoice_payment_identifiers() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare previous jsonb:=case when jsonb_typeof(old.metadata->'invoice'->'payments')='array' then old.metadata->'invoice'->'payments' else '[]'::jsonb end;payments jsonb:=case when new.metadata->'invoice'->'payments' is null or jsonb_typeof(new.metadata->'invoice'->'payments')='null' then '[]'::jsonb else new.metadata->'invoice'->'payments' end;entry jsonb;prior jsonb;id text;owner uuid;begin
 if payments is not distinct from previous then return new; end if;
 if jsonb_typeof(payments) is distinct from 'array' then raise exception 'Invoice payments must be a receipt list'; end if;
 if exists(select 1 from jsonb_array_elements(payments) x where nullif(trim(x->>'id'),'') is not null group by x->>'id' having count(*)>1) then raise exception 'A payment identifier cannot appear twice on an invoice'; end if;
 for entry in select value from jsonb_array_elements(payments) loop
  if exists(select 1 from jsonb_array_elements(previous) x where x=entry) then continue; end if;
  if nullif(entry->>'amount','') is null or (entry->>'amount')::numeric<=0 or (entry->>'amount')::numeric::text in ('NaN','Infinity','-Infinity') then raise exception 'Every new payment needs a valid positive amount'; end if;
  id:=nullif(trim(entry->>'id'),'');if id is null then raise exception 'Every new payment needs a unique idempotency identifier'; end if;
  select x into prior from jsonb_array_elements(previous) x where x->>'id'=id limit 1;
  if prior is not null and prior is distinct from entry and not (is_operations_admin() or is_finance_staff()) then raise exception 'Only the office can correct a recorded receipt' using errcode='42501'; end if;
  select shipment_id into owner from invoice_payment_identifiers where payment_id=id;
  if owner is not null and owner<>new.id then raise exception 'Payment identifier is already attached to another shipment'; end if;
  if owner is null then
   insert into invoice_payment_identifiers(payment_id,shipment_id,original_entry,actor_id) values(id,new.id,coalesce(prior,entry),auth.uid());
  end if;
 end loop;
 return new;end $$;
revoke all on function private.enforce_invoice_payment_identifiers() from public,anon,authenticated;
drop trigger if exists enforce_invoice_payment_identifiers on public.shipments;
create trigger enforce_invoice_payment_identifiers before insert or update of metadata on public.shipments for each row execute function private.enforce_invoice_payment_identifiers();


-- Index foreign keys and driver receipt visibility for reconciliation and parent-row checks.
create index if not exists collection_submission_ship_idx on public.collection_submission_receipts(shipment_id);
create index if not exists collection_completion_financial_idx on public.collection_completion_receipts(financial_receipt_id);
create index if not exists collection_completion_driver_idx on public.collection_completion_receipts(driver_id);
create index if not exists collection_payment_actor_idx on public.collection_payment_keys(actor_id);
create index if not exists collection_payment_stop_idx on public.collection_payment_keys(stop_id);
create index if not exists collection_payment_receipt_idx on public.collection_payment_keys(financial_receipt_id);
create index if not exists collection_zero_approver_idx on public.collection_zero_price_approvals(approved_by);
create index if not exists collection_changes_actor_idx on public.collection_invoice_changes(actor_id);
create index if not exists collection_review_reviewer_idx on public.collection_office_reviews(reviewer_id);
create index if not exists invoice_payment_identifier_actor_idx on public.invoice_payment_identifiers(actor_id);

notify pgrst,'reload schema';
commit;
