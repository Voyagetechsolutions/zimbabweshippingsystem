-- Customer booking changes, collection recovery and financial reporting.
-- Apply after the 20261003 migrations. Existing receipts and issued prices are preserved.
begin;

update public.app_configuration set value = value ||
  '{"doorDeliveryIreland":35,"depositThreshold":1000,"depositPercent":50,"payOnArrivalPremiumPercent":0}'::jsonb
where key = 'booking_fees';
update public.catalogue_items set price_ie = 6 where id = 'seal';
update public.app_configuration set value=jsonb_set(value,'{methods}',
  (select jsonb_agg(case when method->>'id'='pay_on_arrival' then method||jsonb_build_object('note','At or above 1,000: 50% on collection, balance within 30 days. Below 1,000: full payment on collection.') else method end order by ord)
   from jsonb_array_elements(value->'methods') with ordinality as methods(method,ord)),true)
where key='payment_methods' and jsonb_typeof(value->'methods')='array';

create table if not exists public.saved_shipment_details (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  label text not null check (length(trim(label)) between 1 and 100),
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);
alter table public.saved_shipment_details enable row level security;
create policy "Customers manage their shipment templates" on public.saved_shipment_details
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.saved_shipment_details to authenticated;
revoke all on public.saved_shipment_details from anon;
create index saved_shipment_details_owner on public.saved_shipment_details(user_id, created_at desc);

-- Collection date changes must move the shipment to that date's period, not
-- leave it in the period chosen when it was originally booked.
create or replace function public.set_booking_period_from_date() returns trigger
language plpgsql set search_path = public as $$
declare v_date date; v_choice public.route_collection_dates%rowtype; v_period uuid; v_month text;
begin
  if tg_op = 'UPDATE' and new.metadata->'collection' is not distinct from old.metadata->'collection'
     and new.collection_schedule_id is not distinct from old.collection_schedule_id then return new; end if;
  v_date := public.parse_schedule_date(new.metadata->'collection'->>'date');
  select * into v_choice from public.route_collection_dates d
    where d.schedule_id = new.collection_schedule_id and d.pickup_on = v_date and d.deleted_at is null
    order by d.created_at limit 1;
  if found then
    new.collection_period_id := v_choice.collection_period_id;
    new.metadata := jsonb_set(coalesce(new.metadata,'{}'), '{collection}',
      coalesce(new.metadata->'collection','{}') || jsonb_build_object('dateId',v_choice.id,'periodId',v_choice.collection_period_id), true);
  elsif v_date is not null then
    perform pg_advisory_xact_lock(hashtextextended(to_char(v_date,'YYYY-MM'),0));
    v_month:=trim(to_char(v_date,'Month'));
    select id into v_period from public.collection_periods where deleted_at is null and month=v_month and year=extract(year from v_date)::integer order by created_at limit 1;
    if v_period is null then insert into public.collection_periods(name,month,year) values(v_month||' '||extract(year from v_date)::integer,v_month,extract(year from v_date)::integer) returning id into v_period; end if;
    new.collection_period_id:=v_period;
    new.metadata:=jsonb_set(coalesce(new.metadata,'{}'),'{collection}',(coalesce(new.metadata->'collection','{}')-'dateId')||jsonb_build_object('periodId',v_period),true);
  end if;
  return new;
end $$;
create trigger zz_booking_period_from_date before insert or update on public.shipments
  for each row execute function public.set_booking_period_from_date();

-- A newly published date must never move runs already planned for another date.
drop trigger if exists collection_run_follows_schedule on public.collection_schedules;

-- Keep dates published through older admin screens as additional options.
create or replace function public.append_schedule_collection_date() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pickup_on is not null and new.collection_period_id is not null and new.deleted_at is null then
    insert into public.route_collection_dates(schedule_id,collection_period_id,pickup_on,published)
    values(new.id,new.collection_period_id,new.pickup_on,true) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger append_schedule_date after insert or update of pickup_on,collection_period_id on public.collection_schedules
  for each row execute function public.append_schedule_collection_date();

-- Price editable catalogue quantities on the server. Keep approved custom quote
-- lines, replacing only standard goods, purchased drums, seals and delivery.
create or replace function public.reprice_booking_items(p jsonb, p_previous jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_lines jsonb; v_item record; v_qty numeric; v_fee numeric; v_count integer; v_country text := coalesce(p->>'country','United Kingdom');
begin
  if v_country not in ('United Kingdom','Ireland') then raise exception 'Unknown collection country'; end if;
  if jsonb_typeof(coalesce(p->'items','{}')) <> 'object' then raise exception 'Invalid shipment quantities'; end if;
  select coalesce(jsonb_agg(x),'[]') into v_lines from jsonb_array_elements(coalesce(p_previous,'[]')) x
  where not exists (select 1 from public.catalogue_items c where c.label = x->>'description')
    and coalesce(x->>'description','') not like 'Zimbabwe door delivery%'
    and coalesce(x->>'description','') not in ('Metal coded seal','Metal drum purchased from us','Plastic barrel purchased from us');
  for v_item in select key, value from jsonb_each_text(coalesce(p->'items','{}')) loop
    v_qty := v_item.value::numeric;
    if v_qty < 0 or v_qty > 500 or v_qty <> trunc(v_qty) or v_qty::text = 'NaN' then raise exception 'Quantity must be a whole number from 0 to 500'; end if;
    if v_qty = 0 then continue; end if;
    if v_item.key = 'seal' then raise exception 'Use the seals selector'; end if;
    if v_country = 'United Kingdom' and v_item.key ~* '(trunk|storage.?box)' then raise exception 'Trunks and storage boxes are unavailable for UK bookings'; end if;
    select label, case when v_country='Ireland' then price_ie else price_uk end as price into v_item
      from public.catalogue_items where id=v_item.key and active;
    if not found or v_item.price is null then raise exception 'This item needs an approved quote'; end if;
    if v_country='United Kingdom' and v_item.label ~* '(trunk|storage.?box)' then raise exception 'Trunks and storage boxes are unavailable for UK bookings'; end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('description',v_item.label,'quantity',v_qty,'unitPrice',v_item.price));
  end loop;
  v_qty := coalesce((p->>'sealsRequested')::numeric,0);
  if v_qty < 0 or v_qty > 500 or v_qty <> trunc(v_qty) then raise exception 'Invalid seal quantity'; end if;
  if v_qty > 0 then
    select case when v_country='Ireland' then price_ie else price_uk end into v_fee from public.catalogue_items where id='seal';
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('description','Metal coded seal','quantity',v_qty,'unitPrice',v_fee));
  end if;
  v_qty := coalesce((p->'purchaseDrums'->>'quantity')::numeric,0);
  if v_qty < 0 or v_qty > 500 or v_qty <> trunc(v_qty) then raise exception 'Invalid purchased drum quantity'; end if;
  if v_qty > 0 then
    if p->'purchaseDrums'->>'type' not in ('metal','plastic') then raise exception 'Choose a drum type'; end if;
    v_fee := public.config_number('booking_fees',case when p->'purchaseDrums'->>'type'='metal' then 'metalDrumPurchase' else 'plasticDrumPurchase' end,0);
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('description',case when p->'purchaseDrums'->>'type'='metal' then 'Metal drum purchased from us' else 'Plastic barrel purchased from us' end,'quantity',v_qty,'unitPrice',v_fee));
  end if;
  if coalesce(p->>'deliveryMethod','door')='door' then
    v_count := greatest(1,jsonb_array_length(coalesce(p->'deliveryAddressIds','[]'))) + least(20,greatest(0,coalesce((p->>'additionalDeliveryCount')::integer,0)));
    if exists(select 1 from jsonb_array_elements_text(coalesce(p->'deliveryAddressIds','[]')) a(id)
      where not exists(select 1 from public.customer_addresses ca where ca.id=a.id::uuid and ca.user_id=auth.uid())) then raise exception 'Delivery address does not belong to you'; end if;
    v_fee := public.config_number('booking_fees',case when v_country='Ireland' then 'doorDeliveryIreland' else 'doorDeliveryPerAddress' end,case when v_country='Ireland' then 35 else 25 end);
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('description','Zimbabwe door delivery ('||v_count||' address(es))','quantity',v_count,'unitPrice',v_fee));
  end if;
  return v_lines;
end $$;
revoke all on function public.reprice_booking_items(jsonb,jsonb) from public, anon, authenticated;

create or replace function public.collection_payment_terms(p_total numeric,p_method text,p_currency text) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object('amountDueNow',0,'amountDueOnCollection',
    case when lower(regexp_replace(coalesce(p_method,''),'[^a-zA-Z]','','g'))='payonarrival' and p_total>=1000 then round(p_total/2,2) else p_total end,
    'amountDueWithin30Days',case when lower(regexp_replace(coalesce(p_method,''),'[^a-zA-Z]','','g'))='payonarrival' and p_total>=1000 then p_total-round(p_total/2,2) else 0 end,
    'summary',case when lower(regexp_replace(coalesce(p_method,''),'[^a-zA-Z]','','g'))='payonarrival' and p_total>=1000
      then '50% on collection; balance within 30 days of collection.' else 'Full payment on collection.' end,
    'currency',p_currency);
$$;

alter function public.create_customer_booking(jsonb) rename to create_customer_booking_before_oct7;
create function public.create_customer_booking(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_result jsonb; v_ship public.shipments%rowtype; v_invoice jsonb; v_lines jsonb; v_terms jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in to book a shipment'; end if;
  if nullif(p->>'scheduleId','') is not null and not exists(select 1 from public.route_collection_dates d
    where d.schedule_id=(p->>'scheduleId')::uuid and d.pickup_on=public.parse_schedule_date(p->>'collectionDate')
      and d.published and d.deleted_at is null and d.pickup_on>=current_date) then raise exception 'Choose a published upcoming collection date'; end if;
  v_result := public.create_customer_booking_before_oct7(p);
  select * into v_ship from public.shipments where id=(v_result->>'id')::uuid for update;
  v_invoice := coalesce(v_ship.metadata->'invoice','{}');
  v_lines := public.reprice_booking_items(p,v_invoice->'items');
  v_invoice := v_invoice || jsonb_build_object('items',v_lines);
  v_terms := public.collection_payment_terms(public.invoice_total(v_invoice),p->>'paymentMethod',v_invoice->>'currency');
  v_invoice := v_invoice || jsonb_build_object('paymentTerms',v_terms->>'summary');
  update public.shipments set metadata = metadata || jsonb_build_object('bookingDraft',p,'invoice',v_invoice,
    'pricing',coalesce(metadata->'pricing','{}') || jsonb_build_object('estimatedTotal',public.invoice_total(v_invoice),'paymentTerms',v_terms)) where id=v_ship.id;
  return v_result || jsonb_build_object('estimatedTotal',public.invoice_total(v_invoice),'invoice',v_invoice);
end $$;
revoke all on function public.create_customer_booking_before_oct7(jsonb) from public,anon,authenticated;
revoke all on function public.create_customer_booking(jsonb) from public,anon;
grant execute on function public.create_customer_booking(jsonb) to authenticated;

create or replace function public.update_customer_shipment(p_shipment_id uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ship public.shipments%rowtype; v_meta jsonb; v_invoice jsonb; v_draft jsonb; v_lines jsonb; v_terms jsonb; v_collection jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in to edit your booking'; end if;
  select * into v_ship from public.shipments where id=p_shipment_id and user_id=auth.uid() and deleted_at is null for update;
  if not found then raise exception 'Booking not found'; end if;
  if lower(coalesce(v_ship.collection_status,'')) not in ('','awaiting collection')
    or lower(coalesce(v_ship.driver_status,'')) in ('en_route','arrived','collected','completed')
    or lower(v_ship.status) in ('collected','at warehouse','enroute to zimbabwe','in transit','zim warehouse','out for delivery','delivered','cancelled')
    or exists(select 1 from public.driver_run_stops where shipment_id=v_ship.id and status in ('en_route','arrived','completed')) then
    raise exception 'Collection has started. Contact the team for shipment changes; receiver contacts can still be corrected before delivery.';
  end if;
  v_meta := coalesce(v_ship.metadata,'{}'); v_invoice := coalesce(v_meta->'invoice','{}');
  v_collection := coalesce(v_meta->'collection','{}') || jsonb_strip_nulls(jsonb_build_object('route',p->>'route','date',p->>'collectionDate','scheduleId',p->>'scheduleId'));
  if nullif(p->>'scheduleId','') is not null and not exists(select 1 from public.route_collection_dates d
    where d.schedule_id=(p->>'scheduleId')::uuid and d.pickup_on=public.parse_schedule_date(v_collection->>'date')
      and d.published and d.deleted_at is null and d.pickup_on>=current_date) then raise exception 'Choose a published upcoming collection date'; end if;
  if coalesce(nullif(trim(p->'recipient'->>'name'),''),v_meta->'recipient'->>'name','')=''
    or coalesce(nullif(trim(p->'recipient'->>'phone'),''),v_meta->'recipient'->>'phone','')='' then raise exception 'Receiver name and phone are required'; end if;
  v_draft := coalesce(v_meta->'bookingDraft','{}') || p || jsonb_build_object('country',case when coalesce(p->'sender'->>'country',v_meta->'sender'->>'country','') ilike '%ireland%' then 'Ireland' else 'United Kingdom' end);
  if p ? 'items' or p ? 'sealsRequested' or p ? 'purchaseDrums' or p ? 'deliveryMethod' or p ? 'deliveryAddressIds' then
    v_lines := public.reprice_booking_items(v_draft,v_invoice->'items');
    if nullif(v_invoice->>'invoiceNumber','') is not null and v_lines is distinct from v_invoice->'items' then
      raise exception 'An invoice has already been raised. Contact the team to amend billable items.';
    end if;
    v_invoice := v_invoice || jsonb_build_object('items',v_lines);
  end if;
  v_terms := public.collection_payment_terms(public.invoice_total(v_invoice),coalesce(p->>'paymentMethod',v_meta->'pricing'->>'paymentMethod'),v_invoice->>'currency');
  v_meta := v_meta || jsonb_build_object('sender',coalesce(p->'sender',v_meta->'sender'), 'recipient',coalesce(p->'recipient',v_meta->'recipient'),
    'collection',v_collection,'bookingDraft',v_draft,'invoice',v_invoice || jsonb_build_object('paymentTerms',v_terms->>'summary'),
    'shipment',coalesce(v_meta->'shipment','{}')||jsonb_build_object('description',coalesce(p->>'goodsDescription',v_ship.goods_description)),
    'shipmentDetails',coalesce(v_meta->'shipmentDetails','{}')||jsonb_build_object('description',coalesce(p->>'goodsDescription',v_ship.goods_description)),
    'pricing',coalesce(v_meta->'pricing','{}') || jsonb_build_object('paymentMethod',coalesce(p->>'paymentMethod',v_meta->'pricing'->>'paymentMethod'),'estimatedTotal',public.invoice_total(v_invoice),'paymentTerms',v_terms));
  update public.shipments set metadata=v_meta, origin=coalesce(p->>'origin',origin),destination=coalesce(p->>'destination',destination),
    goods_description=coalesce(p->>'goodsDescription',goods_description), seals_requested=coalesce((p->>'sealsRequested')::integer,seals_requested),
    collection_schedule_id=coalesce(nullif(p->>'scheduleId','')::uuid,collection_schedule_id),updated_at=now() where id=v_ship.id;
  insert into public.shipment_events(shipment_id,event_type,actor_id,details) values(v_ship.id,'customer_booking_updated',auth.uid(),jsonb_build_object('fields',array(select jsonb_object_keys(p))));
  return jsonb_build_object('id',v_ship.id,'updatedAt',now());
end $$;
revoke all on function public.update_customer_shipment(uuid,jsonb) from public,anon;
grant execute on function public.update_customer_shipment(uuid,jsonb) to authenticated;

-- The old six-argument driver invoice endpoint writes only driver_invoices.
-- Synchronize that write so admin screens always read the same charge.
create or replace function public.sync_driver_charge_to_shipment() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_invoice jsonb; v_next jsonb;
begin
  select coalesce(metadata->'invoice','{}') into v_invoice from public.shipments where id=new.shipment_id for update;
  if nullif(v_invoice->>'invoiceNumber','') is not null and v_invoice->'items' is not distinct from new.line_items and coalesce(v_invoice->>'currency','GBP')=new.currency and public.invoice_numeric(v_invoice->>'discount')=coalesce(new.discount,0) and abs(public.invoice_total(v_invoice)-coalesce(new.total,0))<0.005 then return new; end if;
  v_next := v_invoice || jsonb_build_object('invoiceNumber',coalesce(nullif(v_invoice->>'invoiceNumber',''),new.invoice_number),'currency',new.currency,'items',new.line_items,
    'discount',coalesce(new.discount,0),'taxRate',case when coalesce(new.subtotal,0)-coalesce(new.discount,0)>0 then coalesce(new.tax,0)*100/(new.subtotal-coalesce(new.discount,0)) else 0 end,
    'issueDate',coalesce(v_invoice->>'issueDate',current_date::text),'notes',coalesce(new.notes,v_invoice->>'notes'));
  if v_next is distinct from v_invoice then
    update public.shipments set metadata=jsonb_set(coalesce(metadata,'{}'),'{invoice}',v_next,true),updated_at=now() where id=new.shipment_id;
  end if;
  return new;
end $$;
create trigger sync_driver_charge after insert or update of line_items,discount,tax,currency on public.driver_invoices
  for each row execute function public.sync_driver_charge_to_shipment();

create or replace function public.admin_plan_collection_run(p_driver_id uuid,p_date date,p_route text,p_shipment_ids uuid[],p_run_id uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_run public.driver_runs%rowtype; v_ship public.shipments%rowtype; v_id uuid; v_order integer; v_stop public.driver_run_stops%rowtype;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin(),false) then raise exception 'Operations access required'; end if;
  if p_date is null or p_date<current_date or nullif(trim(p_route),'') is null then raise exception 'Choose a route and a date today or later'; end if;
  if coalesce(array_length(p_shipment_ids,1),0)=0 then raise exception 'Select customers for this run'; end if;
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
  update public.driver_runs set route_name=trim(p_route),updated_at=now() where id=v_run.id;
  select coalesce(max(stop_order),0) into v_order from public.driver_run_stops where run_id=v_run.id;
  for v_id in select distinct x from unnest(p_shipment_ids) x order by x loop
    select * into v_ship from public.shipments where id=v_id and deleted_at is null for update;
    if not found or lower(coalesce(v_ship.collection_status,''))='collected' or lower(coalesce(v_ship.status,'')) not in ('pending','confirmed','booking confirmed') then raise exception 'A selected shipment is no longer awaiting collection'; end if;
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
end $$;
revoke all on function public.admin_plan_collection_run(uuid,date,text,uuid[],uuid) from public,anon;
grant execute on function public.admin_plan_collection_run(uuid,date,text,uuid[],uuid) to authenticated;

create or replace function public.admin_missed_collections() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin(),false) then raise exception 'Operations access required'; end if;
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v_result from (
    select distinct on (s.id) s.id as shipment_id,st.id as stop_id,s.customer_reference,s.tracking_number,
      s.metadata->'sender' as sender,r.route_name,r.run_date,st.failure_reason,st.failure_note,st.status
    from public.driver_run_stops st join public.driver_runs r on r.id=st.run_id join public.shipments s on s.id=st.shipment_id
    where st.stop_type='collection' and st.status<>'completed' and (st.status='failed' or r.run_date<current_date)
      and s.deleted_at is null and lower(coalesce(s.collection_status,''))<>'collected'
      and lower(coalesce(s.status,'')) not in ('cancelled','delivered','in transit','enroute to zimbabwe','at warehouse','zim warehouse')
      and not exists(select 1 from public.driver_run_stops newer join public.driver_runs nr on nr.id=newer.run_id
        where newer.shipment_id=s.id and newer.id<>st.id and newer.status<>'failed' and nr.status<>'cancelled' and nr.run_date>=current_date)
      and coalesce(public.parse_schedule_date(s.metadata->'collection'->>'date'),r.run_date)<=greatest(current_date,r.run_date)
    order by s.id,r.run_date desc,st.created_at desc
  ) x;
  -- An alert belongs to real operations users, rather than an unreadable zero UUID.
  insert into public.notifications(user_id,title,message,type,related_id,is_read)
  select p.id,'Collection needs rescheduling',coalesce(x->>'customer_reference',x->>'tracking_number')||' was not collected on '||(x->>'run_date')||'. Choose another collection date.',
    'missed_collection',(x->>'stop_id')::uuid,false
  from jsonb_array_elements(v_result) x cross join public.profiles p
  where (p.is_admin or lower(coalesce(p.role,'')) in ('admin','logistics'))
    and not exists(select 1 from public.notifications n where n.user_id=p.id and n.type='missed_collection' and n.related_id=(x->>'stop_id')::uuid);
  return v_result;
end $$;
revoke all on function public.admin_missed_collections() from public,anon;
grant execute on function public.admin_missed_collections() to authenticated;

create or replace function public.admin_reschedule_collection(p_stop_id uuid,p_date date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_stop public.driver_run_stops%rowtype; v_ship public.shipments%rowtype; v_period uuid; v_month text; v_old_date date;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin(),false) then raise exception 'Operations access required'; end if;
  if p_date is null or p_date<current_date then raise exception 'Choose today or a future date'; end if;
  select * into v_stop from public.driver_run_stops where id=p_stop_id and stop_type='collection' for update;
  if not found or v_stop.status='completed' then raise exception 'This collection cannot be rescheduled'; end if;
  select * into v_ship from public.shipments where id=v_stop.shipment_id and deleted_at is null for update;
  if not found or lower(coalesce(v_ship.status,'')) not in ('pending','confirmed','booking confirmed') or lower(coalesce(v_ship.collection_status,''))='collected' then raise exception 'Collection is no longer open'; end if;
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
end $$;
revoke all on function public.admin_reschedule_collection(uuid,date) from public,anon;
grant execute on function public.admin_reschedule_collection(uuid,date) to authenticated;

create or replace function public.company_financial_report() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or public.is_finance_staff(),false) then raise exception 'Admin or finance access required'; end if;
  with invoices as (
    select s.id,s.customer_reference,s.tracking_number,coalesce(s.metadata->'sender'->>'name',trim(coalesce(s.metadata->'sender'->>'firstName','')||' '||coalesce(s.metadata->'sender'->>'lastName',''))) as customer,
      coalesce(p.name,'Unassigned') as period,s.collection_period_id as period_id,
      coalesce(s.metadata->'invoice'->>'currency','GBP') as currency,s.metadata->'invoice'->>'invoiceNumber' as invoice_number,
      s.metadata->'invoice'->>'dueDate' as due_date,public.invoice_total(s.metadata->'invoice') as total,
      public.invoice_paid_amount(s.metadata->'invoice') as paid,
      case when s.metadata->'invoice'->>'paid'='true' and public.invoice_paid_amount(s.metadata->'invoice')=0 then public.invoice_total(s.metadata->'invoice') else 0 end as legacy_settled
    from public.shipments s left join public.collection_periods p on p.id=s.collection_period_id
    where s.deleted_at is null and nullif(s.metadata->'invoice'->>'invoiceNumber','') is not null and nullif(s.metadata->'invoice'->>'deletedAt','') is null
  ), currency_totals as (
    select currency,count(*) as invoices,sum(total) as invoiced,sum(paid) as received,sum(legacy_settled) as legacy_settled,sum(greatest(total-paid-legacy_settled,0)) as outstanding,
      count(*) filter(where total>paid+legacy_settled+0.005) as owing_customers from invoices group by currency
  ), period_totals as (
    select period,period_id,currency,count(*) as invoices,sum(total) as invoiced,sum(paid) as received,sum(legacy_settled) as legacy_settled,sum(greatest(total-paid-legacy_settled,0)) as outstanding
    from invoices group by period,period_id,currency
  ) select jsonb_build_object('currencies',coalesce((select jsonb_agg(to_jsonb(c)) from currency_totals c),'[]'),
    'periods',coalesce((select jsonb_agg(to_jsonb(p) order by received desc) from period_totals p),'[]'),
    'debtors',coalesce((select jsonb_agg(to_jsonb(d) order by balance desc) from (select *,greatest(total-paid-legacy_settled,0) as balance from invoices where total>paid+legacy_settled+0.005) d),'[]'),
    'generatedAt',now()) into v_result;
  return v_result;
end $$;
revoke all on function public.company_financial_report() from public,anon;
grant execute on function public.company_financial_report() to authenticated;
create or replace function public.queue_collection_slot_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare v_target date := current_date + 2; v_count integer := 0; v_row record;
begin
  for v_row in
    select s.id, s.user_id, s.customer_reference, s.tracking_number,
           public.shipment_collection_date(s.collection_schedule_id, s.metadata) as collect_on
      from public.shipments s
     where s.deleted_at is null
       and s.user_id is not null
       and coalesce(s.collection_status, 'Awaiting Collection') <> 'Collected'
       and public.shipment_collection_date(s.collection_schedule_id, s.metadata) = v_target
       and coalesce((select (p.notification_preferences->>'shipment')::boolean
                       from public.profiles p where p.id = s.user_id), true)
       and not exists (
         select 1 from public.collection_slots cs
          where cs.shipment_id = s.id and cs.reminder_sent_at is not null)
  loop
    perform public.ensure_collection_slot(v_row.id);

    insert into public.notifications (user_id, title, message, type, related_id)
    values (
      v_row.user_id,
      'Your collection is in two days',
      coalesce(v_row.customer_reference, v_row.tracking_number)
        || ' is being collected on ' || to_char(v_row.collect_on, 'FMDay FMDD FMMonth')
        || '. If a particular time suits you better, pick a two-hour window between 7am and 11pm in the app —'
        || ' otherwise the driver will call ahead on the day.',
      'shipment',
      v_row.id);

    update public.collection_slots set reminder_sent_at = now() where shipment_id = v_row.id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;

-- Contact corrections and invoice edits share the same lock, preserving the ledger.
create or replace function public.save_staff_invoice(p_shipment_id uuid,p_invoice jsonb,p_sender jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_invoice jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or public.is_finance_staff(),false) then raise exception 'Admin or finance access required'; end if;
  v_invoice:=public.save_shipment_invoice(p_shipment_id,p_invoice);
  update public.shipments set metadata=jsonb_set(metadata,'{sender}',coalesce(metadata->'sender','{}')||p_sender,true),updated_at=now() where id=p_shipment_id;
  return v_invoice;
end $$;
revoke all on function public.save_staff_invoice(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.save_staff_invoice(uuid,jsonb,jsonb) to authenticated;

-- Older customer releases must no longer promise preferred collection times.
create or replace function public.confirm_collection_slot(p_shipment_id uuid,p_start time default null,p_end time default null,p_flexible boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  raise exception 'Collection times are planned by the team. Please update your app to view collection details.';
end $$;
revoke all on function public.confirm_collection_slot(uuid,time,time,boolean) from public,anon;
grant execute on function public.confirm_collection_slot(uuid,time,time,boolean) to authenticated;

create or replace function public.notify_failed_collection() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.stop_type='collection' and new.status='failed' and old.status is distinct from new.status then
    insert into public.notifications(user_id,title,message,type,related_id,is_read)
    select p.id,'Collection needs rescheduling',coalesce(s.customer_reference,s.tracking_number)||' was not collected. Review the failed collection and choose another date.',
      'missed_collection',new.id,false
    from public.profiles p cross join public.shipments s where s.id=new.shipment_id
      and (p.is_admin or lower(coalesce(p.role,'')) in ('admin','logistics'))
      and not exists(select 1 from public.notifications n where n.user_id=p.id and n.type='missed_collection' and n.related_id=new.id);
  end if;
  return new;
end $$;
create trigger notify_failed_collection after update of status on public.driver_run_stops for each row execute function public.notify_failed_collection();

-- Website bookings use server catalogue prices too, including Ireland fees.
alter function public.create_public_booking(jsonb) rename to create_public_booking_before_oct7;
create function public.create_public_booking(p jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_meta jsonb:=coalesce(p->'metadata','{}'); v_draft jsonb; v_invoice jsonb; v_lines jsonb; v_total numeric; v_currency text; v_terms jsonb; v_result jsonb;
begin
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
end $$;
revoke all on function public.create_public_booking_before_oct7(jsonb) from public,anon,authenticated;
revoke all on function public.create_public_booking(jsonb) from public;
grant execute on function public.create_public_booking(jsonb) to anon,authenticated;
revoke all on function public.create_customer_booking_legacy(jsonb), public.create_customer_booking_v2(jsonb),public.create_customer_booking_v3(jsonb) from public,anon,authenticated;
create or replace function public.save_staff_shipment_details(p_shipment_id uuid,p_patch jsonb,p_extra jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_ship public.shipments%rowtype;v_invoice jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or public.is_finance_staff(),false) then raise exception 'Admin or finance access required'; end if;
  select * into v_ship from public.shipments where id=p_shipment_id and deleted_at is null for update;
  if not found then raise exception 'Shipment not found'; end if;
  if p_patch ? 'invoice' and nullif(v_ship.metadata->'invoice'->>'invoiceNumber','') is not null then
    v_invoice:=public.save_shipment_invoice(p_shipment_id,p_patch->'invoice');
    p_patch:=(p_patch-'invoice')||jsonb_build_object('invoice',v_invoice);
  end if;
  update public.shipments set metadata=coalesce(metadata,'{}')||p_patch,
    origin=coalesce(p_extra->>'origin',origin),destination=coalesce(p_extra->>'destination',destination),
    goods_description=coalesce(p_extra->>'goods_description',goods_description),
    can_modify=coalesce((p_extra->>'can_modify')::boolean,can_modify),status=coalesce(p_extra->>'status',status),
    pickup_latitude=coalesce((p_extra->>'pickup_latitude')::float,pickup_latitude),pickup_longitude=coalesce((p_extra->>'pickup_longitude')::float,pickup_longitude),
    updated_at=now() where id=p_shipment_id returning * into v_ship;
  insert into public.shipment_events(shipment_id,event_type,actor_id,details) values(v_ship.id,'staff_booking_updated',auth.uid(),jsonb_build_object('fields',array(select jsonb_object_keys(p_patch))));
  return to_jsonb(v_ship);
end $$;
revoke all on function public.save_staff_shipment_details(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.save_staff_shipment_details(uuid,jsonb,jsonb) to authenticated;

-- Actual collection starts the thirty-day balance period.
create or replace function public.apply_collection_payment_due_date() returns trigger
language plpgsql set search_path=public as $$
declare v_terms jsonb;v_due date;v_total numeric;v_collected date;
begin
  if lower(coalesce(new.collection_status,''))='collected' and (lower(coalesce(old.collection_status,''))<>'collected'
    or (new.metadata->'pricing'->'paymentTerms'->>'collectedOn' is not null and (public.invoice_total(new.metadata->'invoice') is distinct from public.invoice_total(old.metadata->'invoice')
      or new.metadata->'pricing'->>'paymentMethod' is distinct from old.metadata->'pricing'->>'paymentMethod'))) then
    v_collected:=coalesce((new.metadata->'pricing'->'paymentTerms'->>'collectedOn')::date,current_date);
    v_total:=public.invoice_total(new.metadata->'invoice');
    v_terms:=public.collection_payment_terms(v_total,new.metadata->'pricing'->>'paymentMethod',new.metadata->'invoice'->>'currency');
    v_due:=v_collected+case when coalesce((v_terms->>'amountDueWithin30Days')::numeric,0)>0 then 30 else 0 end;
    new.metadata:=coalesce(new.metadata,'{}')||jsonb_build_object('invoice',coalesce(new.metadata->'invoice','{}')||jsonb_build_object('dueDate',v_due,'paymentTerms',v_terms->>'summary'),
      'pricing',coalesce(new.metadata->'pricing','{}')||jsonb_build_object('paymentTerms',v_terms||jsonb_build_object('collectedOn',v_collected,'balanceDueDate',v_due)));
  end if;
  return new;
end $$;
create trigger collection_payment_due before update of collection_status,metadata on public.shipments for each row execute function public.apply_collection_payment_due_date();

-- Stop inserts/transfers from the website also retain the actual planned date.
create or replace function public.apply_collection_run_date() returns trigger
language plpgsql security definer set search_path=public as $$
declare v_run public.driver_runs%rowtype;
begin
  if new.stop_type='collection' and new.status not in ('failed','completed') then
    select * into v_run from public.driver_runs where id=new.run_id;
    update public.shipments set assigned_driver_id=v_run.driver_id,
      metadata=jsonb_set(coalesce(metadata,'{}'),'{collection}',coalesce(metadata->'collection','{}')||jsonb_build_object('date',public.schedule_date_text(v_run.run_date),'plannedRunId',v_run.id),true),updated_at=now()
    where id=new.shipment_id;
  end if;
  return new;
end $$;
create trigger collection_stop_run_date after insert or update of run_id on public.driver_run_stops for each row execute function public.apply_collection_run_date();
create or replace function public.admin_add_collection_date(p_schedule_id uuid,p_date date,p_period_id uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_period uuid:=p_period_id;v_month text;v_row public.route_collection_dates%rowtype;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin(),false) then raise exception 'Operations access required'; end if;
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
end $$;
revoke all on function public.admin_add_collection_date(uuid,date,uuid) from public,anon;
grant execute on function public.admin_add_collection_date(uuid,date,uuid) to authenticated;

-- Repair legacy driver charges only where the shipment has no raised invoice.
update public.driver_invoices d set line_items=d.line_items
where d.id in (select distinct on (di.shipment_id) di.id from public.driver_invoices di
 join public.shipments s on s.id=di.shipment_id
 where s.deleted_at is null and nullif(s.metadata->'invoice'->>'invoiceNumber','') is null
 order by di.shipment_id,di.updated_at desc nulls last,di.id);
commit;
