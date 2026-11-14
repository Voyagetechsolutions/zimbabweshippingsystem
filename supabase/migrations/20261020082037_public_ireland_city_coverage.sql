-- Customers need Ireland route cities to match bookings. Publish only that
-- operational coverage projection; leave the staff configuration row private.
create or replace function public.get_app_configuration() returns jsonb
language sql stable security definer set search_path = '' as $$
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
     'id',id,'label',label,'priceUK',price_uk,'priceIE',price_ie,'note',note,
     'description',description,'category',category,'sortOrder',sort_order
   ) order by sort_order,label) from public.catalogue_items where active),'[]'::jsonb)
 ) from base cross join ireland;
$$;
revoke all on function public.get_app_configuration() from public;
grant execute on function public.get_app_configuration() to anon,authenticated;
notify pgrst,'reload schema';
