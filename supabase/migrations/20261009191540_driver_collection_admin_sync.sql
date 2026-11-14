-- Preserve existing tables and role/assignment model. All writes are atomic.
begin;
create or replace function public.save_driver_collection(p_stop_id uuid,p_submission_id text,p_invoice jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_stop driver_run_stops%rowtype; v_run driver_runs%rowtype; v_ship shipments%rowtype;
  v_row driver_invoices%rowtype; v_meta jsonb; v_original jsonb; v_items jsonb; v_collection jsonb;
  v_payments jsonb; v_entry jsonb; v_hash text; v_previous text; v_number text;
  v_currency text; v_discount numeric; v_rate numeric; v_paid numeric; v_total numeric; v_subtotal numeric; v_tax numeric;
  v_staff boolean; v_line jsonb; v_quantity numeric; v_price numeric;
begin
  if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and staff_active and (is_admin or lower(role) in ('driver','admin','finance','logistics'))) then
    raise exception 'Active staff access required' using errcode='42501';
  end if;
  v_staff := public.is_operations_admin() or public.is_finance_staff();
  if nullif(trim(p_submission_id),'') is null or length(p_submission_id)>200 then raise exception 'Submission identifier required'; end if;
  select * into v_stop from driver_run_stops where id=p_stop_id;
  if not found or v_stop.stop_type<>'collection' then raise exception 'Collection stop required'; end if;
  select * into v_run from driver_runs where id=v_stop.run_id;
  if not found or (not v_staff and v_run.driver_id is distinct from auth.uid()) then raise exception 'Stop is not assigned to you' using errcode='42501'; end if;
  select * into v_ship from shipments where id=v_stop.shipment_id and deleted_at is null for update;
  if not found then raise exception 'Shipment not found'; end if;
  v_collection:=coalesce(v_ship.metadata->'driverCollection','{}');
  v_hash:=md5(p_invoice::text);
  v_previous:=v_collection->'submissions'->>p_submission_id;
  if v_previous is not null then
    if v_previous<>v_hash then raise exception 'Submission identifier already used for different details'; end if;
    select * into v_row from driver_invoices where stop_id=p_stop_id;
    return to_jsonb(v_row)||jsonb_build_object('invoice',v_ship.metadata->'invoice','alreadySaved',true);
  end if;
  if not v_staff and v_stop.status not in ('arrived','completed') then raise exception 'Mark arrived before recording collection details'; end if;
  if not v_staff and v_run.status='cancelled' then raise exception 'Run is cancelled'; end if;
  v_meta:=coalesce(v_ship.metadata->'invoice','{}');
  if v_meta->>'deletedAt' is not null then raise exception 'Restore the invoice first'; end if;
  v_original:=coalesce(v_collection->'bookingInvoice',v_meta);
  if jsonb_typeof(p_invoice->'items') is distinct from 'array' or jsonb_array_length(p_invoice->'items')=0 then raise exception 'Add at least one item'; end if;
  v_items:='[]';
  for v_line in select value from jsonb_array_elements(p_invoice->'items') loop
    v_quantity:=coalesce((v_line->>'quantity')::numeric,1); v_price:=coalesce((v_line->>'unitPrice')::numeric,0);
    if v_quantity<=0 or v_price<0 or v_quantity::text in ('NaN','Infinity','-Infinity') or v_price::text in ('NaN','Infinity','-Infinity') or nullif(trim(v_line->>'description'),'') is null then raise exception 'Invalid item quantity, price or description'; end if;
    v_items:=v_items||jsonb_build_array(jsonb_build_object('itemId',coalesce(nullif(v_line->>'itemId',''),'booking-line-'||jsonb_array_length(v_items)::text),'description',trim(v_line->>'description'),'quantity',v_quantity,'unitPrice',round(v_price,2)));
  end loop;
  if (select count(*)<>count(distinct x->>'itemId') from jsonb_array_elements(v_items)x) then raise exception 'Each item needs a unique identifier'; end if;
  v_currency:=upper(coalesce(nullif(trim(p_invoice->>'currency'),''),v_meta->>'currency','GBP'));
  if v_currency not in ('GBP','EUR','USD') then raise exception 'Unsupported currency'; end if;
  v_discount:=coalesce((p_invoice->>'discount')::numeric,0); v_rate:=coalesce((p_invoice->>'taxRate')::numeric,0); v_paid:=coalesce((p_invoice->>'amountPaid')::numeric,0);
  if v_discount<0 or v_rate<0 or v_rate>100 or v_paid<0 or v_discount::text in ('NaN','Infinity','-Infinity') or v_rate::text in ('NaN','Infinity','-Infinity') or v_paid::text in ('NaN','Infinity','-Infinity') then raise exception 'Invalid discount, tax or payment'; end if;
  v_discount:=round(v_discount,2); v_paid:=round(v_paid,2);
  if not v_staff and v_meta->>'driverConfirmedAt' is not null then
    if (select jsonb_agg(x-'itemId') from jsonb_array_elements(v_meta->'items')x) is distinct from (select jsonb_agg(x-'itemId') from jsonb_array_elements(v_items)x) or coalesce((v_meta->>'discount')::numeric,0)<>v_discount or coalesce((v_meta->>'taxRate')::numeric,0)<>v_rate or v_meta->>'currency'<>v_currency then raise exception 'Confirmed prices can only be changed by the office' using errcode='42501'; end if;
  end if;
  if public.invoice_paid_amount(v_meta)>0 and coalesce(v_meta->>'currency',v_currency)<>v_currency then raise exception 'Cannot change currency after recording payment'; end if;
  select round(sum((x->>'quantity')::numeric*(x->>'unitPrice')::numeric),2) into v_subtotal from jsonb_array_elements(v_items)x;
  if v_discount>v_subtotal then raise exception 'Discount exceeds subtotal'; end if;
  v_tax:=round((v_subtotal-v_discount)*v_rate/100,2); v_total:=v_subtotal-v_discount+v_tax;
  v_payments:=case when jsonb_typeof(v_meta->'payments')='array' then v_meta->'payments' else '[]'::jsonb end;
  if v_paid>0 then
    if nullif(trim(p_invoice->>'paymentMethod'),'') is null then raise exception 'Payment method required'; end if;
    -- An acknowledged cash receipt reduces the balance, but is not bank reconciliation.
    v_entry:=jsonb_build_object('id',p_submission_id,'amount',v_paid,'currency',v_currency,'method',trim(p_invoice->>'paymentMethod'),'date',current_date::text,'recordedAt',now(),'recordedBy',auth.uid(),'stopId',v_stop.id,'status','confirmed','reconciliationStatus','pending');
    v_payments:=v_payments||jsonb_build_array(v_entry);
  end if;
  v_number:=coalesce(nullif(v_meta->>'invoiceNumber',''),'INV-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(v_stop.id::text,'-',''),1,6)));
  insert into driver_invoices(shipment_id,stop_id,driver_id,invoice_number,currency,line_items,subtotal,discount,tax,total,notes)
  values(v_ship.id,v_stop.id,v_run.driver_id,v_number,v_currency,v_items,v_subtotal,v_discount,v_tax,v_total,p_invoice->>'notes')
  on conflict(stop_id) do update set line_items=excluded.line_items,subtotal=excluded.subtotal,discount=excluded.discount,tax=excluded.tax,total=excluded.total,currency=excluded.currency,notes=excluded.notes,updated_at=now() returning * into v_row;
  v_meta:=v_meta||jsonb_build_object('invoiceNumber',v_number,'items',v_items,'currency',v_currency,'discount',v_discount,'taxRate',v_rate,'payments',v_payments,'issueDate',coalesce(v_meta->>'issueDate',current_date::text),'notes',p_invoice->>'notes');
  if coalesce((p_invoice->>'confirm')::boolean,false) then v_meta:=v_meta||jsonb_build_object('driverConfirmedAt',coalesce(v_meta->>'driverConfirmedAt',now()::text),'driverConfirmedBy',auth.uid(),'sentAt',coalesce(v_meta->>'sentAt',now()::text)); end if;
  v_collection:=v_collection||jsonb_build_object('bookingInvoice',v_original,'stopId',v_stop.id,'driverId',v_run.driver_id,'recordedAt',now(),'items',v_items,'total',v_total,'currency',v_currency,'submissions',coalesce(v_collection->'submissions','{}')||jsonb_build_object(p_submission_id,v_hash));
  update shipments set metadata=coalesce(metadata,'{}')||jsonb_build_object('invoice',v_meta,'driverCollection',v_collection),updated_at=now() where id=v_ship.id;
  update driver_invoices set status=public.driver_invoice_status(v_total,public.invoice_paid_amount(v_meta),due_date),updated_at=now() where id=v_row.id;
  insert into audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'DRIVER_COLLECTION_SAVE','DRIVER_INVOICE',v_row.id,jsonb_build_object('stopId',v_stop.id,'submissionId',p_submission_id,'before',v_ship.metadata->'invoice','after',v_meta));
  return to_jsonb(v_row)||jsonb_build_object('invoice',v_meta,'confirmed',coalesce((p_invoice->>'confirm')::boolean,false));
end $$;
revoke all on function public.save_driver_collection(uuid,text,jsonb) from public,anon;
grant execute on function public.save_driver_collection(uuid,text,jsonb) to authenticated;

-- Office amendments update the collection view as well as the invoice, while preserving booked prices.
create or replace function public.sync_driver_charge_to_shipment() returns trigger language plpgsql security definer set search_path=public as $$
declare v_metadata jsonb; v_invoice jsonb; v_next jsonb; v_collection jsonb;
begin
 select coalesce(metadata,'{}') into v_metadata from shipments where id=new.shipment_id for update;
 if not found then return new; end if;
 v_invoice:=coalesce(v_metadata->'invoice','{}');
 v_next:=v_invoice||jsonb_build_object('invoiceNumber',coalesce(nullif(v_invoice->>'invoiceNumber',''),new.invoice_number),'currency',new.currency,'items',new.line_items,'discount',coalesce(new.discount,0),'taxRate',case when new.subtotal-new.discount>0 then new.tax*100/(new.subtotal-new.discount) else 0 end,'issueDate',coalesce(v_invoice->>'issueDate',current_date::text),'notes',coalesce(new.notes,v_invoice->>'notes'));
 v_collection:=v_metadata->'driverCollection';
 if v_collection is not null and (v_collection->'items' is distinct from new.line_items or coalesce((v_collection->>'total')::numeric,0)<>new.total or v_collection->>'currency'<>new.currency) then
  v_metadata:=v_metadata||jsonb_build_object('driverCollection',v_collection||jsonb_build_object('items',new.line_items,'total',new.total,'currency',new.currency,'updatedAt',now(),'updatedBy',auth.uid()));
 end if;
 if v_next is distinct from v_invoice or v_metadata is distinct from (select metadata from shipments where id=new.shipment_id) then
  update shipments set metadata=v_metadata||jsonb_build_object('invoice',v_next),updated_at=now() where id=new.shipment_id;
 end if;
 return new;
end $$;
revoke all on function public.sync_driver_charge_to_shipment() from public,anon,authenticated;

-- Keep both installed-app call signatures, but remove the old booked-price override.
create or replace function public.create_driver_invoice(p_stop_id uuid,p_line_items jsonb,p_discount numeric default 0,p_tax_rate numeric default 0,p_currency text default 'GBP',p_notes text default null,p_amount_paid numeric default null,p_payment_method text default null,p_confirm boolean default false)
returns jsonb language sql security invoker set search_path=public as $$
select public.save_driver_collection(p_stop_id,'legacy-'||md5(jsonb_build_array(p_stop_id,p_line_items,p_discount,p_tax_rate,p_currency,p_notes,p_amount_paid,p_payment_method,p_confirm)::text),jsonb_build_object('items',p_line_items,'discount',p_discount,'taxRate',p_tax_rate,'currency',p_currency,'notes',p_notes,'amountPaid',coalesce(p_amount_paid,0),'paymentMethod',p_payment_method,'confirm',p_confirm));
$$;
create or replace function public.create_driver_invoice(p_stop_id uuid,p_line_items jsonb,p_discount numeric default 0,p_tax_rate numeric default 0,p_currency text default 'GBP',p_notes text default null)
returns jsonb language sql security invoker set search_path=public as $$
select public.create_driver_invoice(p_stop_id,p_line_items,p_discount,p_tax_rate,p_currency,p_notes,null::numeric,null::text,false);
$$;
revoke all on function public.create_driver_invoice(uuid,jsonb,numeric,numeric,text,text) from public,anon;
revoke all on function public.create_driver_invoice(uuid,jsonb,numeric,numeric,text,text,numeric,text,boolean) from public,anon;
grant execute on function public.create_driver_invoice(uuid,jsonb,numeric,numeric,text,text) to authenticated;
grant execute on function public.create_driver_invoice(uuid,jsonb,numeric,numeric,text,text,numeric,text,boolean) to authenticated;

-- Collection confirmation already verifies assigned driver access. QR remains required for delivery invoices.
create or replace function public.require_qr_before_driver_invoice() returns trigger language plpgsql set search_path=public as $$
begin
  if new.stop_id is null then return new; end if;
  if not exists(select 1 from driver_run_stops s join driver_runs r on r.id=s.run_id where s.id=new.stop_id and s.shipment_id=new.shipment_id and
    ((s.stop_type='collection' and s.status in ('arrived','completed') and (r.driver_id=auth.uid() or public.is_operations_admin() or public.is_finance_staff())) or s.qr_verified_at is not null or public.is_operations_admin() or public.is_finance_staff())) then raise exception 'Verify the assigned collection stop before creating the invoice'; end if;
  return new;
end $$;

-- Proofs must reference the same shipment as their authorized stop.
alter policy "Drivers insert own proofs" on public.driver_proofs with check(
 driver_id=auth.uid() and exists(select 1 from driver_run_stops s join driver_runs r on r.id=s.run_id where s.id=driver_proofs.stop_id and s.shipment_id=driver_proofs.shipment_id and r.driver_id=auth.uid())
 and split_part(storage_path,'/',1)=auth.uid()::text and split_part(storage_path,'/',2)=shipment_id::text
);
alter policy "Drivers upload proof photos" on storage.objects with check(
 bucket_id='driver-proofs' and split_part(name,'/',1)=auth.uid()::text
 and exists(select 1 from public.profiles where id=auth.uid() and staff_active and lower(role)='driver')
 and exists(select 1 from public.driver_run_stops s join public.driver_runs r on r.id=s.run_id where r.driver_id=auth.uid() and s.shipment_id::text=split_part(name,'/',2) and split_part(name,'/',3) like s.id::text||'-%')
);
create or replace function public.register_driver_proof(p_id uuid,p_stop_id uuid,p_shipment_id uuid,p_proof_type text,p_storage_path text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_row driver_proofs%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and staff_active and lower(role)='driver') or not exists(select 1 from driver_run_stops s join driver_runs r on r.id=s.run_id where s.id=p_stop_id and s.shipment_id=p_shipment_id and r.driver_id=auth.uid()) then raise exception 'Assigned driver access required' using errcode='42501'; end if;
 if split_part(p_storage_path,'/',1)<>auth.uid()::text or split_part(p_storage_path,'/',2)<>p_shipment_id::text or split_part(p_storage_path,'/',3) not like p_stop_id::text||'-%' then raise exception 'Invalid proof location'; end if;
 if not exists(select 1 from storage.objects where bucket_id='driver-proofs' and name=p_storage_path) then raise exception 'Upload the photograph before saving its reference'; end if;
 insert into driver_proofs(id,shipment_id,stop_id,driver_id,proof_type,storage_path) values(p_id,p_shipment_id,p_stop_id,auth.uid(),p_proof_type,p_storage_path) on conflict(id) do nothing;
 select * into v_row from driver_proofs where id=p_id;
 if v_row.driver_id is distinct from auth.uid() or v_row.shipment_id is distinct from p_shipment_id or v_row.stop_id is distinct from p_stop_id or v_row.storage_path is distinct from p_storage_path or v_row.proof_type is distinct from p_proof_type then raise exception 'Proof identifier already used'; end if;
 return to_jsonb(v_row);
end $$;
revoke all on function public.register_driver_proof(uuid,uuid,uuid,text,text) from public,anon;
grant execute on function public.register_driver_proof(uuid,uuid,uuid,text,text) to authenticated;
commit;
