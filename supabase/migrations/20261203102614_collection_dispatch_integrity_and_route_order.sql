-- All operations preserve issued money and completed stop history.
create or replace function private.driver_route_snapshot(p_run_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.driver_runs; result jsonb;
begin
 select * into r from public.driver_runs where id=p_run_id;
 if auth.uid() is null or not exists(select 1 from public.profiles where id=auth.uid() and coalesce(staff_active,true))
   or not coalesce(r.driver_id=auth.uid() or public.is_operations_admin() or (private.admin_workspace_region() in ('UK','Ireland') and private.regional_driver_run_visible(r.id)),false) then
  raise exception 'This run is not assigned to you' using errcode='42501'; end if;
 select jsonb_build_object('runId',r.id,'driverId',r.driver_id,'status',r.status,'date',r.run_date,'routeName',r.route_name,
  'revision',md5(coalesce(string_agg(st.id::text||':'||st.stop_order||':'||st.status||':'||st.updated_at::text,',' order by st.id),'')||r.status),
  'stops',coalesce(jsonb_agg(jsonb_build_object('stopId',st.id,'shipmentId',st.shipment_id,'stopOrder',st.stop_order,'status',st.status,
   'address',st.address,'latitude',st.latitude,'longitude',st.longitude,'customerName',coalesce(nullif(concat_ws(' ',sh.metadata->'sender'->>'firstName',sh.metadata->'sender'->>'lastName'),''),sh.metadata->'sender'->>'name',sh.customer_reference,'Collection'),
   'trackingNumber',sh.tracking_number,'customerReference',sh.customer_reference,'phone',sh.metadata->'sender'->>'phone',
   'addressVerified',sh.pickup_address_verified,'geocodePrecision',sh.pickup_geocode_precision) order by st.stop_order,st.id) filter(where st.id is not null),'[]')) into result
 from public.driver_run_stops st join public.shipments sh on sh.id=st.shipment_id where st.run_id=r.id;
 return result;
end $$;
revoke all on function private.driver_route_snapshot(uuid) from public,anon;
grant execute on function private.driver_route_snapshot(uuid) to authenticated;
create or replace function public.driver_route_snapshot(p_run_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.driver_route_snapshot(p_run_id); $$;
revoke all on function public.driver_route_snapshot(uuid) from public,anon;
grant execute on function public.driver_route_snapshot(uuid) to authenticated;

create or replace function private.reorder_driver_route(p_run_id uuid,p_stop_ids uuid[],p_revision text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.driver_runs; snapshot jsonb; expected uuid[]; positions integer[]; i integer;
begin
 select * into r from public.driver_runs where id=p_run_id for update;
 snapshot:=private.driver_route_snapshot(p_run_id); -- also authorises the caller
 if r.status not in ('planned','active') then raise exception 'This run is closed'; end if;
 perform 1 from public.driver_run_stops where run_id=p_run_id order by id for update;
 snapshot:=private.driver_route_snapshot(p_run_id);
 if p_revision is not null and snapshot->>'revision' is distinct from p_revision then
  if p_stop_ids is not distinct from (select array_agg(id order by stop_order,id) from public.driver_run_stops where run_id=p_run_id and status not in ('completed','failed')) then return snapshot; end if;
  raise exception 'Dispatch changed this route. Refresh and review the new stops before saving.' using errcode='40001';
 end if;
 select array_agg(id order by id),array_agg(stop_order order by stop_order,id) into expected,positions
 from public.driver_run_stops where run_id=p_run_id and status not in ('completed','failed');
 if cardinality(p_stop_ids) is distinct from coalesce(cardinality(expected),0)
   or (select count(distinct id) from unnest(p_stop_ids) id)<>cardinality(p_stop_ids)
   or exists(select 1 from unnest(p_stop_ids) id where id is null or not(id=any(expected))) then
  raise exception 'Submit every unfinished stop once. Completed stops and stops from other runs cannot be moved.'; end if;
 for i in 1..coalesce(cardinality(p_stop_ids),0) loop
  update public.driver_run_stops set stop_order=positions[i],updated_at=now() where id=p_stop_ids[i];
 end loop;
 update public.driver_runs set optimization_version=coalesce(optimization_version,0)+1,updated_at=now() where id=p_run_id;
 insert into public.audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'REORDER_DRIVER_ROUTE','driver_run',p_run_id,jsonb_build_object('before',snapshot->'stops','stopIds',p_stop_ids));
 return private.driver_route_snapshot(p_run_id);
end $$;
revoke all on function private.reorder_driver_route(uuid,uuid[],text) from public,anon;
grant execute on function private.reorder_driver_route(uuid,uuid[],text) to authenticated;
create or replace function public.reorder_driver_route(p_run_id uuid,p_stop_ids uuid[],p_revision text)
returns jsonb language sql security invoker set search_path='' as $$ select private.reorder_driver_route(p_run_id,p_stop_ids,p_revision); $$;
revoke all on function public.reorder_driver_route(uuid,uuid[],text) from public,anon;
grant execute on function public.reorder_driver_route(uuid,uuid[],text) to authenticated;
-- Older installed clients keep working, with the same integrity checks.
create or replace function public.reorder_driver_stops(p_run_id uuid,p_stop_ids uuid[])
returns jsonb language sql security invoker set search_path='' as $$ select private.reorder_driver_route(p_run_id,p_stop_ids,null); $$;

-- Remove the old date-only/month heuristic. The final trigger resolves a published occurrence.
create or replace function public.assign_collection_period() returns trigger language plpgsql set search_path='' as $$ begin return new; end $$;
create or replace function public.set_booking_period_from_date() returns trigger language plpgsql security definer set search_path='' as $$
declare d public.route_collection_dates; cs public.collection_schedules; region text; sender jsonb; postcode text; chosen date;
begin
 if tg_op='UPDATE' and new.metadata->'collection' is not distinct from old.metadata->'collection'
  and new.collection_schedule_id is not distinct from old.collection_schedule_id then return new; end if;
 if tg_op='UPDATE' and (lower(coalesce(old.collection_status,''))='collected' or exists(select 1 from public.collection_completion_receipts where shipment_id=old.id)) then return new; end if;
 sender:=coalesce(new.metadata->'sender',new.metadata->'senderDetails','{}');
 postcode:=upper(regexp_replace(coalesce(sender->>'postalCode',sender->>'postcode',''),'\s','','g'));
 region:=coalesce(private.shipment_workspace_region(new),private.initial_shipment_workspace_region(new));
 if exists(select 1 from (values(sender->>'country'),(new.metadata->'bookingDraft'->>'country')) country(value)
   where private.collection_business_region(value) is not null and private.collection_business_region(value) is distinct from region) then
  raise exception 'Collection country conflicts with this booking workspace. Ask company administration to verify the country before changing its route.'; end if;
 if region='UK' and new.collection_schedule_id is not null and postcode<>'' and postcode !~ '^(GIR0AA|[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2})$' then raise exception 'Pickup postcode: enter a complete UK postcode, for example NN3 2RQ.'; end if;
 if region='UK' and postcode ~ '^[AC-FHKNPRTV-Y][0-9]{2}[0-9AC-FHKNPRTV-Y]{4}$' then raise exception 'Collection country: this looks like an Irish Eircode. Select Ireland or correct the postcode.'; end if;
 if region='Ireland' and postcode ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$' and postcode !~ '^BT' then raise exception 'Collection country: this is a UK postcode. Correct the country or postcode.'; end if;
 chosen:=public.parse_schedule_date(new.metadata->'collection'->>'date');
 if new.collection_schedule_id is null or chosen is null then
  if tg_op='UPDATE' and old.collection_run_id is not null then
   if exists(select 1 from public.driver_run_stops st join public.driver_runs r on r.id=st.run_id where st.shipment_id=new.id and st.status not in ('completed','failed') and r.status='active') then raise exception 'Dispatch must review removal from an active collection run.'; end if;
   update public.driver_run_stops st set status='failed',failure_reason='other',failure_note='Collection requires a new route/date confirmation',updated_at=now()
    from public.driver_runs r where r.id=st.run_id and r.status='planned' and st.shipment_id=new.id and st.status='planned';
  end if;
  new.collection_run_id:=null;new.assigned_driver_id:=null;
  new.collection_period_id:=null;
  new.metadata:=jsonb_set(coalesce(new.metadata,'{}'),'{collection}',(coalesce(new.metadata->'collection','{}')-'dateId'-'periodId')||jsonb_build_object('requiresConfirmation',true),true);
  return new;
 end if;
 select * into cs from public.collection_schedules where id=new.collection_schedule_id and deleted_at is null;
 if not found or cs.approved is not true or private.collection_business_region(cs.country) is distinct from region then raise exception 'Collection schedule: select an approved route in the collection country.'; end if;
 select * into d from public.route_collection_dates where schedule_id=cs.id and pickup_on=chosen and published and deleted_at is null order by created_at limit 1;
 if not found or d.collection_period_id is null then raise exception 'Collection date: this date is not published for the selected route. Choose an available date.'; end if;
 if tg_op='UPDATE' and (new.collection_schedule_id is distinct from old.collection_schedule_id or chosen is distinct from public.parse_schedule_date(old.metadata->'collection'->>'date')) then
  if exists(select 1 from public.driver_run_stops st join public.driver_runs r on r.id=st.run_id where st.shipment_id=new.id and st.status not in ('completed','failed') and r.status='active') then
   raise exception 'This collection run has started. Dispatch must confirm its transfer.'; end if;
  update public.driver_run_stops st set status='failed',failure_reason='other',failure_note='Booking moved to another published collection',updated_at=now()
   from public.driver_runs r where st.run_id=r.id and st.shipment_id=new.id and r.status='planned' and st.status='planned';
  new.assigned_driver_id:=null;
 end if;
 new.collection_period_id:=d.collection_period_id;
 new.collection_run_id:=public.ensure_collection_run(cs.route,chosen,cs.id,cs.country);
 new.metadata:=jsonb_set(coalesce(new.metadata,'{}'),'{collection}',coalesce(new.metadata->'collection','{}')||jsonb_build_object('route',cs.route,'dateId',d.id,'periodId',d.collection_period_id,'serviceRegion',region,'validatedPostcode',postcode,'requiresConfirmation',false),true);
 return new;
end $$;

create or replace function public.ensure_collection_run(p_route text,p_date date,p_schedule_id uuid default null,p_country text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare g public.collection_runs;
begin
 if nullif(trim(p_route),'') is null then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended('collection-group:'||p_route||coalesce(p_date::text,''),0));
 select * into g from public.collection_runs where route=p_route and collection_date is not distinct from p_date for update;
 if found then
  if g.deleted_at is not null or g.status in ('completed','cancelled') then raise exception 'Collection group is closed. Dispatch must publish an open collection.'; end if;
  if g.country is not null and private.collection_business_region(g.country) is distinct from private.collection_business_region(p_country) then raise exception 'This route/date already belongs to another country. Dispatch must correct the published route configuration.'; end if;
  update public.collection_runs set schedule_id=coalesce(schedule_id,p_schedule_id),country=coalesce(country,p_country) where id=g.id;
  return g.id;
 end if;
 insert into public.collection_runs(route,collection_date,schedule_id,country) values(p_route,p_date,p_schedule_id,p_country) returning id into g.id;
 return g.id;
end $$;

-- A collection group is the unassigned draft; a driver_run is created by existing driver assignment.
revoke all on function public.ensure_collection_run(text,date,uuid,text) from public,anon,authenticated;
revoke all on function public.set_booking_period_from_date() from public,anon,authenticated;
create or replace function private.ensure_published_collection_group() returns trigger language plpgsql security definer set search_path='' as $$
declare cs public.collection_schedules;
begin
 select * into cs from public.collection_schedules where id=new.schedule_id;
 if new.published and new.deleted_at is null and cs.approved and cs.deleted_at is null then
  perform public.ensure_collection_run(cs.route,new.pickup_on,cs.id,cs.country);
 end if;
 return new;
end $$;
revoke all on function private.ensure_published_collection_group() from public,anon,authenticated;
create trigger ensure_published_collection_group after insert or update on public.route_collection_dates for each row execute function private.ensure_published_collection_group();

create or replace function public.attach_shipment_to_run(p_shipment_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare sh public.shipments; cs public.collection_schedules; dt date; group_id uuid;
begin
 select * into sh from public.shipments where id=p_shipment_id and deleted_at is null for update;
 if not found then return null; end if;
 if auth.uid() is not null and sh.user_id is distinct from auth.uid() and sh.assigned_driver_id is distinct from auth.uid()
  and not public.is_operations_admin() and not coalesce(private.admin_workspace_region()=private.shipment_workspace_region(sh),false) then raise exception 'Booking unavailable' using errcode='42501'; end if;
 if lower(coalesce(sh.collection_status,''))='collected' then return sh.collection_run_id; end if;
 select * into cs from public.collection_schedules where id=sh.collection_schedule_id and approved and deleted_at is null;
 dt:=public.parse_schedule_date(sh.metadata->'collection'->>'date');
 if cs.id is null or dt is null or private.collection_business_region(cs.country) is distinct from private.shipment_workspace_region(sh) then return null; end if;
 if not exists(select 1 from public.route_collection_dates where schedule_id=cs.id and pickup_on=dt and published and deleted_at is null) then return null; end if;
 group_id:=public.ensure_collection_run(cs.route,dt,cs.id,cs.country);
 if sh.collection_run_id is distinct from group_id then update public.shipments set collection_run_id=group_id where id=sh.id; end if;
 return group_id;
end $$;
create or replace function public.attach_new_shipment_to_run() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform public.attach_shipment_to_run(new.id); -- no silent failures
 return null;
end $$;
revoke all on function public.attach_shipment_to_run(uuid) from public,anon;
grant execute on function public.attach_shipment_to_run(uuid) to authenticated;
revoke all on function public.attach_new_shipment_to_run() from public,anon,authenticated;

-- Add new bookings to assigned draft runs; active runs require explicit dispatch approval.
create or replace function private.sync_collection_group_stop() returns trigger language plpgsql security definer set search_path='' as $$
declare cr public.collection_runs; dr public.driver_runs; n integer; addr text;
begin
 if pg_trigger_depth()>4 or new.collection_run_id is null or lower(coalesce(new.collection_status,''))='collected' then return new; end if;
 if tg_op='UPDATE' and new.collection_run_id is not distinct from old.collection_run_id and new.status is not distinct from old.status and new.deleted_at is not distinct from old.deleted_at then return new; end if;
 select * into cr from public.collection_runs where id=new.collection_run_id and deleted_at is null for update;
 select * into dr from public.driver_runs where id=cr.driver_run_id for update;
 if dr.id is null or dr.status<>'planned' then return new; end if;
 if new.deleted_at is not null or lower(coalesce(new.status,'')) in ('cancelled','canceled') then
  update public.driver_run_stops set status='failed',failure_reason='other',failure_note='Booking cancelled or removed before run started',updated_at=now() where run_id=dr.id and shipment_id=new.id and status='planned'; return new;
 end if;
 if lower(coalesce(new.status,'')) not in ('confirmed','booking confirmed') then return new; end if;
 if exists(select 1 from public.driver_run_stops s join public.driver_runs r on r.id=s.run_id where s.shipment_id=new.id and s.stop_type='collection' and s.status not in ('failed','completed') and r.status in ('planned','active')) then return new; end if;
 select coalesce(max(stop_order),0)+1 into n from public.driver_run_stops where run_id=dr.id;
 addr:=concat_ws(', ',new.metadata->'sender'->>'address',new.metadata->'sender'->>'city',coalesce(new.metadata->'sender'->>'postalCode',new.metadata->'sender'->>'postcode'),cr.country);
 insert into public.driver_run_stops(run_id,shipment_id,stop_order,stop_type,address,latitude,longitude) values(dr.id,new.id,n,'collection',addr,new.pickup_latitude,new.pickup_longitude);
 update public.shipments set assigned_driver_id=dr.driver_id where id=new.id;
 return new;
end $$;
revoke all on function private.sync_collection_group_stop() from public,anon,authenticated;
create trigger sync_collection_group_stop after insert or update of collection_run_id,status,deleted_at on public.shipments for each row execute function private.sync_collection_group_stop();

create or replace function private.transfer_collection(p_stop_id uuid,p_date_id uuid,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare st public.driver_run_stops; sh public.shipments; dt public.route_collection_dates; cs public.collection_schedules; g uuid; before_state jsonb;
begin
 if auth.uid() is null or not(public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then raise exception 'Dispatch access required' using errcode='42501'; end if;
 if length(trim(coalesce(p_reason,'')))<5 then raise exception 'Enter the reason for this transfer'; end if;
 select * into st from public.driver_run_stops where id=p_stop_id and stop_type='collection' for update;
 if st.id is null or st.status='completed' then raise exception 'Only unfinished collections can be transferred'; end if;
 select * into sh from public.shipments where id=st.shipment_id and deleted_at is null for update;
 if sh.id is null or lower(coalesce(sh.collection_status,''))='collected' or exists(select 1 from public.collection_completion_receipts where shipment_id=sh.id) then raise exception 'Collection already completed'; end if;
 if private.admin_workspace_region() in ('UK','Ireland') then perform private.assert_regional_shipment(sh.id); end if;
 select * into dt from public.route_collection_dates where id=p_date_id and published and deleted_at is null and pickup_on>=current_date;
 select * into cs from public.collection_schedules where id=dt.schedule_id and approved and deleted_at is null;
 if cs.id is null or private.collection_business_region(cs.country) is distinct from private.shipment_workspace_region(sh) then raise exception 'Choose a published collection in this booking country'; end if;
 if public.canonical_route_name(cs.route) is distinct from public.canonical_route_name(sh.metadata->'collection'->>'route') then raise exception 'Destination route does not cover this booking. Correct and verify its address before transferring.'; end if;
 if exists(select 1 from public.driver_run_stops x join public.driver_runs r on r.id=x.run_id where x.shipment_id=sh.id and x.id<>st.id and x.stop_type='collection' and x.status not in ('failed','completed') and r.status in ('planned','active')) then raise exception 'This booking already has another active stop. Review that run first.'; end if;
 g:=public.ensure_collection_run(cs.route,dt.pickup_on,cs.id,cs.country);
 if exists(select 1 from public.collection_runs c join public.driver_runs r on r.id=c.driver_run_id where c.id=g and r.status<>'planned') then raise exception 'Destination run has started or closed. Dispatch must choose a draft run.'; end if;
 before_state:=jsonb_build_object('stop',to_jsonb(st),'scheduleId',sh.collection_schedule_id,'periodId',sh.collection_period_id,'collection',sh.metadata->'collection');
 update public.driver_run_stops set status='failed',failure_reason='other',failure_note='Rescheduled: '||p_reason,updated_at=now() where id=st.id;
 update public.shipments set collection_schedule_id=cs.id,collection_period_id=dt.collection_period_id,collection_run_id=g,assigned_driver_id=null,driver_status=null,
  metadata=jsonb_set(coalesce(metadata,'{}'),'{collection}',(coalesce(metadata->'collection','{}')-'plannedRunId')||jsonb_build_object('date',public.schedule_date_text(dt.pickup_on),'route',cs.route,'dateId',dt.id,'periodId',dt.collection_period_id,'rescheduledAt',now()),true),updated_at=now() where id=sh.id;
 update public.collection_slots set dispatch_start=null,dispatch_end=null,dispatch_set_at=null,customer_accepted_at=null where shipment_id=sh.id;
 update public.notifications set is_read=true where type='missed_collection' and related_id=st.id;
 insert into public.audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'TRANSFER_COLLECTION','shipment',sh.id,jsonb_build_object('before',before_state,'dateId',dt.id,'groupId',g,'reason',p_reason));
 return jsonb_build_object('id',sh.id,'date',dt.pickup_on,'route',cs.route,'periodId',dt.collection_period_id,'groupId',g);
end $$;
revoke all on function private.transfer_collection(uuid,uuid,text) from public,anon;
grant execute on function private.transfer_collection(uuid,uuid,text) to authenticated;
create or replace function public.transfer_collection(p_stop_id uuid,p_date_id uuid,p_reason text) returns jsonb language sql security invoker set search_path='' as $$ select private.transfer_collection(p_stop_id,p_date_id,p_reason); $$;
revoke all on function public.transfer_collection(uuid,uuid,text) from public,anon;
grant execute on function public.transfer_collection(uuid,uuid,text) to authenticated;
-- Compatibility: old date-only UI must select an actual occurrence, never invent a period.
create or replace function public.admin_reschedule_collection(p_stop_id uuid,p_date date) returns jsonb language plpgsql security invoker set search_path='' as $$
declare choice uuid;
begin
 select d.id into choice from public.driver_run_stops st join public.shipments sh on sh.id=st.shipment_id
 join public.route_collection_dates d on d.schedule_id=sh.collection_schedule_id and d.pickup_on=p_date and d.published and d.deleted_at is null where st.id=p_stop_id;
 if choice is null then raise exception 'No published collection on that date for this route. Choose a scheduled collection date.'; end if;
 return private.transfer_collection(p_stop_id,choice,'Office rescheduled the missed collection');
end $$;
create table private.collection_recovery_approvals(
 id uuid primary key default gen_random_uuid(),stop_id uuid not null references public.driver_run_stops(id),
 reviewer_id uuid not null references public.profiles(id),evidence text not null check(length(trim(evidence))>=15),
 expected_invoice jsonb not null,collected_at timestamptz not null,created_at timestamptz not null default now(),transaction_id bigint not null default txid_current()
);
alter table private.collection_recovery_approvals enable row level security;
create index collection_recovery_guard_idx on private.collection_recovery_approvals(stop_id,reviewer_id,transaction_id);
revoke all on private.collection_recovery_approvals from public,anon,authenticated;
create trigger immutable_collection_recovery before update or delete on private.collection_recovery_approvals for each row execute function private.collection_evidence_immutable();

create or replace function private.require_collection_receipt() returns trigger language plpgsql security definer set search_path='' as $$
declare sh public.shipments; f public.collection_submission_receipts; rid uuid:=gen_random_uuid(); approved boolean;
begin
 if new.stop_type<>'collection' or new.status<>'completed' or (tg_op='UPDATE' and old.status='completed') then return new; end if;
 select * into sh from public.shipments where id=new.shipment_id for update;
 select exists(select 1 from private.collection_recovery_approvals a where a.stop_id=new.id and a.reviewer_id=auth.uid() and a.transaction_id=txid_current() and a.expected_invoice=sh.metadata->'invoice') into approved;
 if auth.uid() is null or not (approved and private.collection_office_access()) and
  (not exists(select 1 from public.profiles where id=auth.uid() and staff_active and (is_admin or lower(role) in ('driver','admin','logistics')))
   or not exists(select 1 from public.driver_runs where id=new.run_id and driver_id=auth.uid())) then raise exception 'Assigned driver or verified office recovery required' using errcode='42501'; end if;
 select * into f from public.collection_submission_receipts where stop_id=new.id and confirmed
  and private.collection_financial_snapshot(invoice_snapshot)=private.collection_financial_snapshot(sh.metadata->'invoice') order by created_at desc limit 1;
 if not found or sh.metadata->'driverCollection'->>'stopId' is distinct from new.id::text or sh.metadata->'invoice'->>'driverConfirmedAt' is null then raise exception 'A confirmed financial receipt is required. Request driver synchronization; no money can be reconstructed automatically.'; end if;
 insert into public.collection_completion_receipts(id,stop_id,financial_receipt_id,shipment_id,driver_id,invoice_snapshot,booking_snapshot)
 values(rid,new.id,f.id,sh.id,(select driver_id from public.driver_runs where id=new.run_id),f.invoice_snapshot,f.booking_snapshot);
 update public.shipments set metadata=coalesce(metadata,'{}')||jsonb_build_object('collectionReceipt',jsonb_build_object('id',rid,'financialReceiptId',f.id,'confirmedAt',now())) where id=sh.id;
 insert into public.audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'COLLECTION_COMPLETION_RECEIPT','SHIPMENT',sh.id,jsonb_build_object('receiptId',rid,'financialReceiptId',f.id,'stopId',new.id,'officeRecovery',approved));
 return new;
end $$;

create or replace function private.recover_collection_completion(p_stop_id uuid,p_expected_invoice jsonb,p_evidence text,p_collected_at timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare st public.driver_run_stops; sh public.shipments; approval uuid; receipt uuid;
begin
 if auth.uid() is null or not private.collection_office_access() then raise exception 'Active office financial access required' using errcode='42501'; end if;
 select * into st from public.driver_run_stops where id=p_stop_id and stop_type='collection' for update;
 if st.id is null then raise exception 'Collection stop not found'; end if;
 perform private.assert_regional_shipment(st.shipment_id);
 select * into sh from public.shipments where id=st.shipment_id and deleted_at is null for update;
 select id into receipt from public.collection_completion_receipts where stop_id=st.id;
 if receipt is not null then return jsonb_build_object('receiptId',receipt,'alreadyRecovered',true); end if;
 if st.status<>'arrived' then raise exception 'Only an unfinished arrived collection can be recovered'; end if;
 if p_expected_invoice is distinct from sh.metadata->'invoice' then raise exception 'Invoice changed. Refresh and review the current evidence.' using errcode='40001'; end if;
 if coalesce(length(trim(p_evidence)),0)<15 or p_collected_at is null or p_collected_at>now() or p_collected_at<sh.created_at then raise exception 'Enter verified evidence and the actual collection date/time'; end if;
 insert into private.collection_recovery_approvals(stop_id,reviewer_id,evidence,expected_invoice,collected_at) values(st.id,auth.uid(),p_evidence,p_expected_invoice,p_collected_at) returning id into approval;
 -- The normal receipt trigger still requires an exact, confirmed financial receipt.
 update public.driver_run_stops set status='completed',completed_at=p_collected_at,updated_at=now() where id=st.id;
 select id into receipt from public.collection_completion_receipts where stop_id=st.id;
 update public.shipments set status=case when lower(status) in ('pending','confirmed','booking confirmed') then 'Collected' else status end,collection_status='Collected',collected_at=p_collected_at,collected_by=(select driver_id from public.driver_runs where id=st.run_id),driver_status='collected',updated_at=now() where id=sh.id;
 insert into public.audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'RECOVER_COLLECTION_COMPLETION','SHIPMENT',sh.id,jsonb_build_object('approvalId',approval,'receiptId',receipt,'beforeStop',to_jsonb(st),'beforeCollectionStatus',sh.collection_status,'evidence',p_evidence,'actualCollectedAt',p_collected_at));
 return jsonb_build_object('receiptId',receipt,'approvalId',approval);
end $$;
revoke all on function private.recover_collection_completion(uuid,jsonb,text,timestamptz) from public,anon;
grant execute on function private.recover_collection_completion(uuid,jsonb,text,timestamptz) to authenticated;
create or replace function public.recover_collection_completion(p_stop_id uuid,p_expected_invoice jsonb,p_evidence text,p_collected_at timestamptz)
returns jsonb language sql security invoker set search_path='' as $$ select private.recover_collection_completion(p_stop_id,p_expected_invoice,p_evidence,p_collected_at); $$;
revoke all on function public.recover_collection_completion(uuid,jsonb,text,timestamptz) from public,anon;
grant execute on function public.recover_collection_completion(uuid,jsonb,text,timestamptz) to authenticated;

create or replace function private.request_collection_sync(p_stop_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare st public.driver_run_stops; driver uuid;
begin
 if auth.uid() is null or not private.collection_office_access() then raise exception 'Office access required' using errcode='42501'; end if;
 select * into st from public.driver_run_stops where id=p_stop_id;
 if st.id is null then raise exception 'Collection not found'; end if;
 perform private.assert_regional_shipment(st.shipment_id);
 select driver_id into driver from public.driver_runs where id=st.run_id;
 insert into public.notifications(user_id,title,message,type,related_id) values(driver,'Collection synchronization requested','Open Pending collections on the original collection phone, review this shipment and retry its saved submission.','collection_sync_requested',st.shipment_id);
 insert into public.audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'REQUEST_COLLECTION_SYNC','SHIPMENT',st.shipment_id,jsonb_build_object('stopId',st.id,'driverId',driver));
end $$;
revoke all on function private.request_collection_sync(uuid) from public,anon;
grant execute on function private.request_collection_sync(uuid) to authenticated;
create or replace function public.request_collection_sync(p_stop_id uuid) returns void language sql security invoker set search_path='' as $$ select private.request_collection_sync(p_stop_id); $$;
revoke all on function public.request_collection_sync(uuid) from public,anon;
grant execute on function public.request_collection_sync(uuid) to authenticated;
create or replace function private.collection_transfer_choices(p_stop_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare sh public.shipments; st public.driver_run_stops;
begin
 if auth.uid() is null or not (public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then raise exception 'Dispatch access required' using errcode='42501'; end if;
 select * into st from public.driver_run_stops where id=p_stop_id and stop_type='collection';
 select * into sh from public.shipments where id=st.shipment_id and deleted_at is null;
 if sh.id is null or st.status='completed' then raise exception 'Unfinished collection required'; end if;
 perform private.assert_regional_shipment(sh.id);
 return jsonb_build_object('current',jsonb_build_object('reference',coalesce(sh.customer_reference,sh.tracking_number),'route',sh.metadata->'collection'->>'route','date',(select run_date from public.driver_runs where id=st.run_id),'period',(select name from public.collection_periods where id=sh.collection_period_id)),
 'choices',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'date',d.pickup_on,'route',cs.route,'country',cs.country,'period',p.name) order by d.pickup_on),'[]')
 from public.route_collection_dates d join public.collection_schedules cs on cs.id=d.schedule_id join public.collection_periods p on p.id=d.collection_period_id
 where d.published and d.deleted_at is null and d.pickup_on>=current_date and cs.approved and cs.deleted_at is null and p.deleted_at is null
 and private.collection_business_region(cs.country)=private.shipment_workspace_region(sh)
 and public.canonical_route_name(cs.route)=public.canonical_route_name(sh.metadata->'collection'->>'route')
 and d.pickup_on is distinct from (select run_date from public.driver_runs where id=st.run_id)
 and not exists(select 1 from public.collection_runs g join public.driver_runs r on r.id=g.driver_run_id where g.schedule_id=cs.id and g.collection_date=d.pickup_on and r.status<>'planned')));
end $$;
revoke all on function private.collection_transfer_choices(uuid) from public,anon;
grant execute on function private.collection_transfer_choices(uuid) to authenticated;
create or replace function public.collection_transfer_choices(p_stop_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.collection_transfer_choices(p_stop_id); $$;
revoke all on function public.collection_transfer_choices(uuid) from public,anon;
grant execute on function public.collection_transfer_choices(uuid) to authenticated;
create or replace function private.collection_dispatch_exceptions() returns jsonb language plpgsql security definer set search_path='' as $$
declare region text:=private.admin_workspace_region();
begin
 if auth.uid() is null or not (public.is_operations_admin() or coalesce(region in ('UK','Ireland'),false)) then raise exception 'Dispatch access required' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(x order by x->>'date',x->>'reference'),'[]') from (
  select jsonb_build_object('shipmentId',s.id,'reference',coalesce(s.customer_reference,s.tracking_number),'route',cs.route,'region',private.shipment_workspace_region(s),
   'date',s.metadata->'collection'->>'date','period',(select name from public.collection_periods where id=s.collection_period_id),
   'issue',case when cs.id is null then 'Collection route needs confirmation' when private.collection_business_region(cs.country) is distinct from private.shipment_workspace_region(s) then 'Country and schedule conflict'
   when d.id is null then 'No published collection occurrence' when d.collection_period_id is distinct from s.collection_period_id then 'Collection period does not match selected date'
   when s.collection_run_id is null then 'Booking missing its draft group' when dr.status='active' then 'Dispatch approval needed to add to active run' else 'Assigned draft run is missing this booking' end) x
  from public.shipments s left join public.collection_schedules cs on cs.id=s.collection_schedule_id
  left join public.route_collection_dates d on d.schedule_id=cs.id and d.pickup_on=public.parse_schedule_date(s.metadata->'collection'->>'date') and d.published and d.deleted_at is null
  left join public.collection_runs g on g.id=s.collection_run_id left join public.driver_runs dr on dr.id=g.driver_run_id
  where s.deleted_at is null and lower(coalesce(s.collection_status,''))<>'collected' and lower(coalesce(s.status,'')) in ('pending','confirmed','booking confirmed')
   and (region is null or region=private.shipment_workspace_region(s))
   and (cs.id is null or d.id is null or private.collection_business_region(cs.country) is distinct from private.shipment_workspace_region(s) or d.collection_period_id is distinct from s.collection_period_id or s.collection_run_id is null
    or (dr.id is not null and not exists(select 1 from public.driver_run_stops st where st.shipment_id=s.id and st.run_id=dr.id and st.status not in ('failed'))))
  order by s.created_at desc limit 500
 ) exceptions);
end $$;
revoke all on function private.collection_dispatch_exceptions() from public,anon;
grant execute on function private.collection_dispatch_exceptions() to authenticated;
create or replace function public.collection_dispatch_exceptions() returns jsonb language sql security invoker set search_path='' as $$ select private.collection_dispatch_exceptions(); $$;
revoke all on function public.collection_dispatch_exceptions() from public,anon;
grant execute on function public.collection_dispatch_exceptions() to authenticated;
notify pgrst,'reload schema';
