-- Atomic collection prices/payment/completion, with a guard for legacy clients.
begin;
CREATE OR REPLACE FUNCTION public.complete_driver_pickup(p_stop_id uuid, p_details_confirmed boolean, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_stop public.driver_run_stops%rowtype; v_ship public.shipments%rowtype; v_method text;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()
    and coalesce(staff_active,true) and (is_admin or lower(role) in ('driver','admin','dispatcher','logistics'))) then
    raise exception 'Active driver access required' using errcode = '42501';
  end if;
  select * into v_stop from public.driver_run_stops where id = p_stop_id for update;
  if not found or v_stop.stop_type is distinct from 'collection' then raise exception 'Collection stop required'; end if;
  if not exists (select 1 from public.driver_runs where id = v_stop.run_id and driver_id = auth.uid()) then
    raise exception 'Stop is not assigned to you' using errcode = '42501';
  end if;
  -- A retry after a lost response must not create another event or change payment.
  if v_stop.status = 'completed' then return jsonb_build_object('shipmentId',v_stop.shipment_id,'status','Collected','alreadyCompleted',true); end if;
  if not exists (select 1 from public.driver_attendance where driver_id = auth.uid()
    and work_date = current_date and clocked_in_at is not null and clocked_out_at is null) then
    raise exception 'Clock in before completing a collection';
  end if;
  if v_stop.status <> 'arrived' then raise exception 'Mark arrived before completing the collection'; end if;
  if p_details_confirmed is distinct from true then raise exception 'Confirm the customer, pickup address and goods first'; end if;
  select * into v_ship from public.shipments where id = v_stop.shipment_id and deleted_at is null for update;
  if not found then raise exception 'Shipment not found'; end if;
  if v_ship.assigned_driver_id is not null and v_ship.assigned_driver_id <> auth.uid() then
    raise exception 'Another driver is assigned to this shipment';
  end if;
  if lower(coalesce(v_ship.status,'')) in ('collected','at warehouse','enroute to zimbabwe','delivered','cancelled','canceled')
    or lower(coalesce(v_ship.collection_status,'')) = 'collected' then raise exception 'This shipment is no longer awaiting collection'; end if;
  -- Legacy clients must explicitly confirm prices before they can discard a draft.
  if v_ship.metadata->'invoice'->>'driverConfirmedAt' is null
    or v_ship.metadata->'driverCollection'->>'stopId' is distinct from v_stop.id::text
    or not exists (select 1 from public.driver_invoices where stop_id=v_stop.id and driver_id=auth.uid()) then
    raise exception 'Prices have not been confirmed and saved. Confirm the invoice first, or update the staff app to save prices and complete together.';
  end if;
  v_method := case when v_stop.qr_verified_at is not null then 'qr'
    when v_stop.code_verified_at is not null then 'code' else 'driver_confirmation' end;
  update public.shipments set status = 'Collected', collection_status = 'Collected', driver_status = 'collected',
    collected_at = now(), collected_by = auth.uid(), updated_at = now(),
    metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('collectionHandover',jsonb_build_object(
      'driverId',auth.uid(),'stopId',v_stop.id,'confirmedAt',now(),'verifiedBy',v_method,'notes',nullif(trim(p_notes),'')))
    where id = v_ship.id;
  update public.driver_run_stops set status = 'completed',completed_at = now(),updated_at = now() where id = v_stop.id;
  update public.route_collection_claims set status = 'completed',completed_at = now(),updated_at = now()
    where shipment_id = v_ship.id and driver_id = auth.uid();
  insert into public.shipment_events(shipment_id,event_type,previous_status,new_status,actor_id,details)
    values(v_ship.id,'collection_handover',v_ship.status,'Collected',auth.uid(),
      jsonb_build_object('stopId',v_stop.id,'verifiedBy',v_method,'detailsConfirmed',true,'notes',p_notes));
  if not exists (select 1 from public.driver_run_stops where run_id = v_stop.run_id and status not in ('completed','failed')) then
    update public.driver_runs set status = 'completed',completed_at = now(),updated_at = now() where id = v_stop.run_id;
  end if;
  return jsonb_build_object('shipmentId',v_ship.id,'status','Collected','verifiedBy',v_method);
end $function$
;
revoke all on function public.complete_driver_pickup(uuid,boolean,text) from public,anon;
grant execute on function public.complete_driver_pickup(uuid,boolean,text) to authenticated;

create schema if not exists private;
grant usage on schema private to authenticated;
create or replace function private.finish_driver_collection(
  p_stop_id uuid, p_submission_id text, p_invoice jsonb,
  p_details_confirmed boolean, p_notes text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_stop public.driver_run_stops%rowtype; v_ship public.shipments%rowtype;
  v_saved jsonb; v_completed jsonb; v_previous text;
begin
  if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid()
    and coalesce(staff_active,true) and (is_admin or lower(role) in ('driver','admin','logistics'))) then
    raise exception 'Active driver access required' using errcode='42501';
  end if;
  select * into v_stop from public.driver_run_stops where id=p_stop_id for update;
  if not found or v_stop.stop_type is distinct from 'collection' then raise exception 'Collection stop required'; end if;
  if not exists(select 1 from public.driver_runs where id=v_stop.run_id and driver_id=auth.uid()) then
    raise exception 'Stop is not assigned to you' using errcode='42501';
  end if;
  if p_details_confirmed is distinct from true then raise exception 'Confirm the customer, pickup address and goods first'; end if;
  if nullif(trim(p_submission_id),'') is null or length(p_submission_id)>200 then raise exception 'Submission identifier required'; end if;
  select * into v_ship from public.shipments where id=v_stop.shipment_id and deleted_at is null for update;
  if not found then raise exception 'Shipment not found'; end if;
  v_previous:=v_ship.metadata->'driverCollection'->'submissions'->>p_submission_id;
  if v_previous is not null and v_previous<>md5(p_invoice::text) then
    raise exception 'Submission identifier already used for different details';
  end if;
  if v_stop.status='completed' then
    if v_previous is null then raise exception 'Collection already completed. Ask the office to review any further price or payment changes.'; end if;
    -- A lost response must not overwrite later office corrections or record cash again.
    return jsonb_build_object('collectionCompletion',jsonb_build_object('alreadyCompleted',true,'status','Collected'),'invoice',v_ship.metadata->'invoice');
  end if;
  if v_previous is null and (not (p_invoice ? 'expectedInvoice')
    or coalesce(v_ship.metadata->'invoice','null'::jsonb) is distinct from p_invoice->'expectedInvoice') then
    raise exception 'The office has changed the invoice. Refresh the collection and review the latest prices before completing.';
  end if;
  if coalesce((p_invoice->>'confirm')::boolean,false) is distinct from true then raise exception 'Confirm collection prices before completing'; end if;
  v_saved:=public.save_driver_collection(p_stop_id,p_submission_id,p_invoice);
  v_completed:=public.complete_driver_pickup(p_stop_id,p_details_confirmed,p_notes);
  return v_saved||jsonb_build_object('collectionCompletion',v_completed);
end $$;
revoke all on function private.finish_driver_collection(uuid,text,jsonb,boolean,text) from public,anon;
grant execute on function private.finish_driver_collection(uuid,text,jsonb,boolean,text) to authenticated;

create or replace function public.finish_driver_collection(
  p_stop_id uuid, p_submission_id text, p_invoice jsonb,
  p_details_confirmed boolean, p_notes text default null)
returns jsonb language sql security invoker set search_path='' as $$
  select private.finish_driver_collection(p_stop_id,p_submission_id,p_invoice,p_details_confirmed,p_notes);
$$;
revoke all on function public.finish_driver_collection(uuid,text,jsonb,boolean,text) from public,anon;
grant execute on function public.finish_driver_collection(uuid,text,jsonb,boolean,text) to authenticated;
notify pgrst, 'reload schema';

commit;
