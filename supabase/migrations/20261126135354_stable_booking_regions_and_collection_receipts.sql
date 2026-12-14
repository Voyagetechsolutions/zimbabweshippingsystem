-- Preserve regional ownership independently of mutable pickup address/schedule.
-- Existing explicit company assignments take precedence during the snapshot.
CREATE OR REPLACE FUNCTION private.initial_shipment_workspace_region(s shipments)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$
;
insert into private.regional_record_assignments(kind,record_id,region)
select 'booking',s.id,private.initial_shipment_workspace_region(s)
from public.shipments s
where private.initial_shipment_workspace_region(s) in ('UK','Ireland')
on conflict(kind,record_id) do nothing;

create or replace function private.shipment_workspace_region(s public.shipments)
returns text language sql stable set search_path='' as $$
 select region from private.regional_record_assignments
 where kind='booking' and record_id=s.id;
$$;

create function private.assign_new_booking_workspace()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_region text;
begin
 v_region:=private.initial_shipment_workspace_region(new);
 if v_region in ('UK','Ireland') then
  insert into private.regional_record_assignments(kind,record_id,region)
  values('booking',new.id,v_region) on conflict(kind,record_id) do nothing;
 end if;
 return new;
end;
$$;
revoke all on function private.initial_shipment_workspace_region(public.shipments) from public,anon,authenticated;
revoke all on function private.assign_new_booking_workspace() from public,anon,authenticated;
create trigger a_booking_workspace_assignment after insert on public.shipments
 for each row execute function private.assign_new_booking_workspace();

-- The receipt and the next expectedInvoice must reflect trigger-normalized data.
CREATE OR REPLACE FUNCTION private.save_driver_collection_checked(p_stop_id uuid, p_submission_id text, p_invoice jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
 -- BEFORE triggers normalize payment identifiers and paid totals. Return the
 -- committed row as the optimistic concurrency baseline, never pre-trigger JSON.
 select metadata->'invoice' into inv from public.shipments where id=sh.id;
 result:=result||jsonb_build_object('invoice',inv);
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
end $function$
;
