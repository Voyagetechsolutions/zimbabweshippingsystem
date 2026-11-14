-- Independent drum purchases and reliable pre-collection customer amendments.
begin;
create or replace function public.normalize_drum_purchases(p jsonb) returns jsonb
language plpgsql immutable set search_path=public as $$
declare v_m numeric; v_p numeric;
begin
  if p is null or p='null'::jsonb then return '{"metal":0,"plastic":0}'::jsonb; end if;
  if jsonb_typeof(p)<>'object' then raise exception 'Invalid purchased drums'; end if;
  if p ? 'type' and coalesce(p->>'type','') not in ('metal','plastic') then raise exception 'Choose a drum type'; end if;
  v_m:=coalesce((p->>'metal')::numeric,case when p->>'type'='metal' then (p->>'quantity')::numeric end,0);
  v_p:=coalesce((p->>'plastic')::numeric,case when p->>'type'='plastic' then (p->>'quantity')::numeric end,0);
  if v_m::text='NaN' or v_p::text='NaN' or v_m<0 or v_p<0 or v_m>500 or v_p>500 or v_m<>trunc(v_m) or v_p<>trunc(v_p) then raise exception 'Purchased drum quantities must be whole numbers from 0 to 500'; end if;
  return jsonb_build_object('metal',v_m,'plastic',v_p);
end $$;
revoke all on function public.normalize_drum_purchases(jsonb) from public,anon,authenticated;

create or replace function public.booking_line_key(p jsonb) returns text
language sql immutable set search_path=public as $$
  select case when lower(trim(coalesce(p->>'description',p->>'item',''))) ~ '(zimbabwe door delivery|door[ -]?to[ -]?door delivery)' then 'door_delivery'
    else lower(trim(coalesce(p->>'description',p->>'item',''))) end;
$$;
revoke all on function public.booking_line_key(jsonb) from public,anon,authenticated;

do $$ begin
  if to_regprocedure('public.reprice_booking_items_before_mixed_drums(jsonb,jsonb)') is null then
    alter function public.reprice_booking_items(jsonb,jsonb) rename to reprice_booking_items_before_mixed_drums;
  end if;
end $$;
create or replace function public.reprice_booking_items(p jsonb,p_previous jsonb default '[]') returns jsonb
language plpgsql set search_path=public as $$
declare v_lines jsonb; v_drums jsonb; v_type text; v_qty numeric; v_fee numeric; v_previous jsonb; v_pricing jsonb:=p; v_retained jsonb:='[]'; v_catalog record; v_existing numeric; v_country text:=coalesce(p->>'country','United Kingdom');
begin
  v_drums:=public.normalize_drum_purchases(p->'purchaseDrums');
  -- Historical bookings can retain an item no longer offered in that country.
  -- Increasing it remains forbidden; this must not block unrelated corrections.
  for v_catalog in select * from public.catalogue_items where (v_country='United Kingdom' and (id||' '||label) ~* '(trunk|storage.?box)') or not active or (case when v_country='Ireland' then price_ie else price_uk end) is null loop
    select coalesce(sum(public.invoice_numeric(x->>'quantity')),0) into v_existing from jsonb_array_elements(coalesce(p_previous,'[]')) x where public.booking_line_key(x)=lower(trim(v_catalog.label));
    if v_existing>0 and coalesce((p->'items'->>v_catalog.id)::numeric,0)=v_existing then
      v_pricing:=jsonb_set(v_pricing,'{items}',coalesce(v_pricing->'items','{}')-v_catalog.id,true);
      select v_retained||coalesce(jsonb_agg(x),'[]') into v_retained from jsonb_array_elements(p_previous) x where public.booking_line_key(x)=lower(trim(v_catalog.label));
    end if;
  end loop;
  select coalesce(jsonb_agg(x),'[]') into v_previous from jsonb_array_elements(coalesce(p_previous,'[]')) x
    where public.booking_line_key(x)<>'door_delivery'
      and public.booking_line_key(x) not in ('metal coded seal','metal drum purchased from us','plastic barrel purchased from us')
      and not exists(select 1 from public.catalogue_items c where lower(trim(c.label))=public.booking_line_key(x));
  v_lines:=public.reprice_booking_items_before_mixed_drums(v_pricing||jsonb_build_object('purchaseDrums',null),v_previous);
  foreach v_type in array array['metal','plastic'] loop
    v_qty:=(v_drums->>v_type)::numeric;
    if v_qty=0 then continue; end if;
    v_fee:=public.config_number('booking_fees',case when v_country='Ireland' then case when v_type='metal' then 'metalDrumPurchaseIreland' else 'plasticDrumPurchaseIreland' end else case when v_type='metal' then 'metalDrumPurchase' else 'plasticDrumPurchase' end end,case when v_country='Ireland' then 60 else 0 end);
    v_lines:=v_lines||jsonb_build_array(jsonb_build_object('description',case when v_type='metal' then 'Metal drum purchased from us' else 'Plastic barrel purchased from us' end,'quantity',v_qty,'unitPrice',v_fee));
  end loop;
  return v_lines||v_retained;
end $$;
revoke all on function public.reprice_booking_items_before_mixed_drums(jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.reprice_booking_items(jsonb,jsonb) from public,anon,authenticated;

create or replace function public.update_customer_shipment(p_shipment_id uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ship public.shipments%rowtype; v_meta jsonb; v_invoice jsonb; v_draft jsonb; v_lines jsonb; v_terms jsonb; v_collection jsonb; v_requested jsonb; v_line jsonb; v_old_qty numeric; v_new_qty numeric; v_sender jsonb; v_recipient jsonb; v_paid numeric;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Invalid booking details'; end if;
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
  if v_collection is distinct from coalesce(v_meta->'collection','{}') and nullif(p->>'scheduleId','') is not null and not exists(select 1 from public.route_collection_dates d
    where d.schedule_id=(p->>'scheduleId')::uuid and d.pickup_on=public.parse_schedule_date(v_collection->>'date')
      and d.published and d.deleted_at is null and d.pickup_on>=current_date) then raise exception 'Choose a published upcoming collection date'; end if;
  if coalesce(nullif(trim(p->'recipient'->>'name'),''),v_meta->'recipient'->>'name','')=''
    or coalesce(nullif(trim(p->'recipient'->>'phone'),''),v_meta->'recipient'->>'phone','')='' then raise exception 'Receiver name and phone are required'; end if;
  v_sender := coalesce(p->'sender',v_meta->'sender',v_meta->'senderDetails','{}');
  if nullif(trim(coalesce(v_sender->>'firstName','')||' '||coalesce(v_sender->>'lastName','')),'') is not null then v_sender:=v_sender||jsonb_build_object('name',trim(coalesce(v_sender->>'firstName','')||' '||coalesce(v_sender->>'lastName',''))); end if;
  v_recipient := coalesce(p->'recipient',v_meta->'recipient',v_meta->'recipientDetails','{}');
  if jsonb_typeof(v_sender) is distinct from 'object' or jsonb_typeof(v_recipient) is distinct from 'object' then raise exception 'Invalid contact details'; end if;
  if nullif(trim(v_recipient->>'name'),'') is null or nullif(trim(v_recipient->>'phone'),'') is null then raise exception 'Receiver name and phone are required'; end if;
  v_draft := coalesce(v_meta->'bookingDraft','{}') || p || jsonb_build_object('country',case when coalesce(v_sender->>'country',v_meta->'bookingDraft'->>'country','') ilike '%ireland%' then 'Ireland' else 'United Kingdom' end);
  if p ? 'items' or p ? 'sealsRequested' or p ? 'purchaseDrums' or p ? 'deliveryMethod' or p ? 'deliveryAddressIds' then
    v_lines := public.reprice_booking_items(case when nullif(v_invoice->>'invoiceNumber','') is not null and not exists(select 1 from jsonb_array_elements(coalesce(v_invoice->'items','[]')) x where public.booking_line_key(x)='door_delivery') then v_draft||jsonb_build_object('deliveryMethod','self_collection') else v_draft end,v_invoice->'items');
    if nullif(v_invoice->>'invoiceNumber','') is not null then
      -- Keep every issued line and its approved price. Only additional quantities
      -- are priced from today's catalogue; receipts and invoice identity survive.
      v_requested := v_lines; v_lines := coalesce(v_invoice->'items','[]');
      for v_line in select jsonb_build_object('key',public.booking_line_key(x),'quantity',sum(public.invoice_numeric(x->>'quantity'))) from jsonb_array_elements(v_lines) x group by public.booking_line_key(x) loop
        select coalesce(sum(public.invoice_numeric(x->>'quantity')),0) into v_new_qty from jsonb_array_elements(v_requested) x where public.booking_line_key(x)=v_line->>'key';
        if v_new_qty < (v_line->>'quantity')::numeric then raise exception 'Existing invoiced quantities cannot be reduced. Contact the team for corrections.'; end if;
      end loop;
      for v_line in select distinct on (public.booking_line_key(x)) x from jsonb_array_elements(v_requested) x order by public.booking_line_key(x) loop
        select coalesce(sum(public.invoice_numeric(x->>'quantity')),0) into v_old_qty from jsonb_array_elements(v_invoice->'items') x where public.booking_line_key(x)=public.booking_line_key(v_line);
        select coalesce(sum(public.invoice_numeric(x->>'quantity')),0) into v_new_qty from jsonb_array_elements(v_requested) x where public.booking_line_key(x)=public.booking_line_key(v_line);
        if v_new_qty > v_old_qty then v_lines := v_lines || jsonb_build_array(v_line||jsonb_build_object('quantity',v_new_qty-v_old_qty)); end if;
      end loop;
      if v_lines is distinct from v_invoice->'items' and v_invoice->>'paid'='true' and public.invoice_paid_amount(v_invoice)=0 then raise exception 'Contact the team to add items to this settled invoice.'; end if;
    end if;
    v_invoice := v_invoice || jsonb_build_object('items',v_lines);
  end if;
  if nullif(v_invoice->>'invoiceNumber','') is not null and coalesce(v_invoice->>'currency','GBP')<>(case when v_draft->>'country'='Ireland' then 'EUR' else 'GBP' end) then raise exception 'Contact the team to change collection country on an issued invoice.'; end if;
  if nullif(v_invoice->>'invoiceNumber','') is not null then
    v_paid:=public.invoice_paid_amount(v_invoice);
    if v_paid>0 then v_invoice:=v_invoice||jsonb_build_object('paid',v_paid>=public.invoice_total(v_invoice)-0.005); end if;
  end if;
  v_terms := public.collection_payment_terms(public.invoice_total(v_invoice),coalesce(p->>'paymentMethod',v_meta->'pricing'->>'paymentMethod'),v_invoice->>'currency');
  v_meta := v_meta || jsonb_build_object('sender',v_sender,'senderDetails',v_sender,'recipient',v_recipient,'recipientDetails',v_recipient,
    'collection',v_collection,'bookingDraft',v_draft||jsonb_build_object('sender',v_sender,'recipient',v_recipient),
    'purchasedDrums',public.normalize_drum_purchases(v_draft->'purchaseDrums'),'sealsRequested',coalesce(v_draft->'sealsRequested',v_meta->'sealsRequested','0'),'invoice',v_invoice || jsonb_build_object('paymentTerms',v_terms->>'summary'),
    'shipment',coalesce(v_meta->'shipment','{}')||jsonb_build_object('description',coalesce(p->>'goodsDescription',v_ship.goods_description)),
    'shipmentDetails',coalesce(v_meta->'shipmentDetails','{}')||jsonb_build_object('description',coalesce(p->>'goodsDescription',v_ship.goods_description)),
    'pricing',coalesce(v_meta->'pricing','{}') || jsonb_build_object('paymentMethod',coalesce(p->>'paymentMethod',v_meta->'pricing'->>'paymentMethod'),'estimatedTotal',public.invoice_total(v_invoice),'paymentTerms',v_terms));
  if p ? 'items' then
    v_meta:=jsonb_set(v_meta,'{shipment}',coalesce(v_meta->'shipment','{}')||jsonb_build_object('drums',coalesce((v_draft->'items'->>'metal_drum')::integer,0)+coalesce((v_draft->'items'->>'plastic_drum')::integer,0),'boxes',coalesce((v_draft->'items'->>'trunk')::integer,0)),true);
    v_meta:=jsonb_set(v_meta,'{shipmentDetails}',coalesce(v_meta->'shipmentDetails','{}')||jsonb_build_object('drumQuantity',v_meta->'shipment'->'drums','includeDrums',(v_meta->'shipment'->>'drums')::integer>0,'trunkQuantity',v_meta->'shipment'->'boxes','includeTrunks',(v_meta->'shipment'->>'boxes')::integer>0),true);
  end if;
  update public.shipments set metadata=v_meta, origin=coalesce(p->>'origin',origin),destination=coalesce(p->>'destination',destination),
    goods_description=coalesce(p->>'goodsDescription',goods_description), seals_requested=coalesce((p->>'sealsRequested')::integer,seals_requested),
    collection_schedule_id=coalesce(nullif(p->>'scheduleId','')::uuid,collection_schedule_id),updated_at=now() where id=v_ship.id;
  if nullif(v_invoice->>'invoiceNumber','') is not null then
    -- The customer RPC has already checked ownership and the collection cutoff.
    -- The generic finance synchronizer intentionally rejects customer roles.
    update public.driver_invoices set line_items=v_invoice->'items',subtotal=public.invoice_subtotal(v_invoice),total=public.invoice_total(v_invoice),
      tax=greatest(0,public.invoice_total(v_invoice)-greatest(0,public.invoice_subtotal(v_invoice)-public.invoice_numeric(v_invoice->>'discount'))),
      status=public.driver_invoice_status(public.invoice_total(v_invoice),public.invoice_paid_amount(v_invoice),due_date),updated_at=now()
      where shipment_id=v_ship.id and voided_at is null;
  end if;
  insert into public.shipment_events(shipment_id,event_type,actor_id,details) values(v_ship.id,'customer_booking_updated',auth.uid(),jsonb_build_object('fields',array(select jsonb_object_keys(p))));
  return jsonb_build_object('id',v_ship.id,'updatedAt',now());
end $$;
revoke all on function public.update_customer_shipment(uuid,jsonb) from public,anon;
grant execute on function public.update_customer_shipment(uuid,jsonb) to authenticated;

create or replace function public.create_customer_booking(p jsonb) returns jsonb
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
  update public.shipments set metadata = metadata || jsonb_build_object('bookingDraft',p,'invoice',v_invoice,'purchasedDrums',public.normalize_drum_purchases(p->'purchaseDrums'),
    'pricing',coalesce(metadata->'pricing','{}') || jsonb_build_object('estimatedTotal',public.invoice_total(v_invoice),'paymentTerms',v_terms)) where id=v_ship.id;
  return v_result || jsonb_build_object('estimatedTotal',public.invoice_total(v_invoice),'invoice',v_invoice);
end $$;
notify pgrst,'reload schema';
commit;
