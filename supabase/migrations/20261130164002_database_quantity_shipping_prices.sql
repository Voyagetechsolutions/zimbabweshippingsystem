-- Structured tiers are the single source for server calculations and client displays.
insert into public.app_configuration(key,value,audience,description,active)
values('drum_shipping_pricing','{"UK":[{"minQuantity":1,"maxQuantity":1,"unitPrice":280},{"minQuantity":2,"maxQuantity":4,"unitPrice":260},{"minQuantity":5,"maxQuantity":null,"unitPrice":250}]}',
'public','Shipping price per drum by combined metal/plastic shipping quantity. Purchased empty drums are separate.',true)
on conflict(key) do nothing;

create or replace function private.validate_drum_shipping_pricing()
returns trigger language plpgsql set search_path='' as $$
declare tier jsonb; next_quantity numeric:=1; first_quantity numeric; last_quantity numeric; price numeric;
begin
 if new.key<>'drum_shipping_pricing' then return new; end if;
 if new.audience<>'public' or new.active is not true then raise exception 'Drum shipping pricing must stay active and public'; end if;
 if jsonb_typeof(new.value->'UK') is distinct from 'array' or jsonb_array_length(new.value->'UK')=0 then raise exception 'Add the UK drum shipping tiers'; end if;
 for tier in select value from jsonb_array_elements(new.value->'UK') loop
  if jsonb_typeof(tier->'minQuantity') is distinct from 'number' or jsonb_typeof(tier->'unitPrice') is distinct from 'number'
    or (tier->'maxQuantity' is not null and jsonb_typeof(tier->'maxQuantity') not in ('number','null')) then raise exception 'Tier quantities and prices must be numbers'; end if;
  first_quantity:=(tier->>'minQuantity')::numeric;last_quantity:=(tier->>'maxQuantity')::numeric;price:=(tier->>'unitPrice')::numeric;
  if next_quantity is null or first_quantity is distinct from next_quantity or first_quantity<>trunc(first_quantity)
    or (last_quantity is not null and (last_quantity<first_quantity or last_quantity<>trunc(last_quantity)))
    or price<0 or price<>round(price,2) then raise exception 'Tiers must cover every quantity from 1 without gaps or overlap, with valid prices'; end if;
  next_quantity:=last_quantity+1;
 end loop;
 if next_quantity is not null then raise exception 'The final tier must have maxQuantity null to cover larger bookings'; end if;
 new.updated_at:=now();
 return new;
end;
$$;
revoke all on function private.validate_drum_shipping_pricing() from public,anon,authenticated;
create trigger validate_drum_shipping_pricing before insert or update on public.app_configuration
 for each row execute function private.validate_drum_shipping_pricing();

create or replace function private.uk_drum_shipping_unit_price(p_quantity numeric)
returns numeric language plpgsql stable set search_path='' as $$
declare result numeric; tiers jsonb;
begin
 if p_quantity is null or p_quantity<1 or p_quantity<>trunc(p_quantity) or p_quantity::text in ('NaN','Infinity','-Infinity') then raise exception 'Enter a positive whole shipping drum quantity'; end if;
 select value->'UK' into tiers from public.app_configuration where key='drum_shipping_pricing' and active;
 select (tier->>'unitPrice')::numeric into result from jsonb_array_elements(coalesce(tiers,'[]')) tier
 where p_quantity>=(tier->>'minQuantity')::numeric and ((tier->>'maxQuantity') is null or p_quantity<=(tier->>'maxQuantity')::numeric)
 limit 1;
 if result is null then raise exception 'Current drum shipping rates are unavailable. Contact the office.'; end if;
 return result;
end;
$$;
revoke all on function private.uk_drum_shipping_unit_price(numeric) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.reprice_booking_items(p jsonb, p_previous jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
  if v_country='United Kingdom' then
    select coalesce(sum((x->>'quantity')::numeric),0) into v_qty
    from jsonb_array_elements(v_lines) x where exists(select 1 from public.catalogue_items c
      where c.id in ('plastic_drum','metal_drum') and c.label=x->>'description');
    if v_qty>0 then
      v_fee:=private.uk_drum_shipping_unit_price(v_qty);
      select coalesce(jsonb_agg(case when exists(select 1 from public.catalogue_items c
        where c.id in ('plastic_drum','metal_drum') and c.label=x->>'description')
        then jsonb_set(x,'{unitPrice}',to_jsonb(v_fee)) else x end order by ord),'[]')
      into v_lines from jsonb_array_elements(v_lines) with ordinality as t(x,ord);
    end if;
  end if;
  return v_lines||v_retained;
end $function$
;
CREATE OR REPLACE FUNCTION public.get_app_configuration()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with base as (
   select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) value from public.app_configuration
   where active and (audience='public' or (auth.uid() is not null and audience='authenticated')
     or (auth.uid() is not null and public.is_staff_member()))
 ), ireland as (
   select coalesce(jsonb_agg(jsonb_build_object('route',r->>'route','cities',coalesce(r->'cities','[]'::jsonb))),'[]'::jsonb) routes
   from public.app_configuration cfg cross join lateral jsonb_array_elements(coalesce(cfg.value->'ireland','[]'::jsonb)) r
   where cfg.key='route_templates' and cfg.active
 )
 select jsonb_build_object(
   'configuration',base.value || case when base.value ? 'route_templates' then '{}'::jsonb
     else jsonb_build_object('route_templates',jsonb_build_object('ireland',ireland.routes)) end,
   'catalogue',coalesce((select jsonb_agg(jsonb_build_object(
     'id',id,'label',label,'priceUK',case when id in ('plastic_drum','metal_drum') then private.uk_drum_shipping_unit_price(1) else price_uk end,'priceIE',price_ie,'note',case when id in ('plastic_drum','metal_drum') then 'Shipping rates use the combined number of metal and plastic shipping drums.' else note end,
     'description',description,'category',category,'sortOrder',sort_order,
     'priceTiersUK',case when id in ('plastic_drum','metal_drum') then base.value->'drum_shipping_pricing'->'UK' end,
     'pricingGroup',case when id in ('plastic_drum','metal_drum') then 'shipping_drums' end
   ) order by sort_order,label) from public.catalogue_items where active),'[]'::jsonb)
 ) from base cross join ireland;
$function$
;
-- Existing invoices and shipments are intentionally not repriced by this migration.
notify pgrst,'reload schema';
