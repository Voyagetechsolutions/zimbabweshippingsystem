-- Ireland purchase prices are separate from UK prices. Existing invoices are unchanged.
begin;
update public.app_configuration set value = value || jsonb_build_object('doorDeliveryIreland',35,'metalDrumPurchaseIreland',60,'plasticDrumPurchaseIreland',60), updated_at=now() where key='booking_fees';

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
    v_fee := public.config_number('booking_fees',case when v_country='Ireland' then case when p->'purchaseDrums'->>'type'='metal' then 'metalDrumPurchaseIreland' else 'plasticDrumPurchaseIreland' end else case when p->'purchaseDrums'->>'type'='metal' then 'metalDrumPurchase' else 'plasticDrumPurchase' end end,case when v_country='Ireland' then 60 else 0 end);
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

commit;
