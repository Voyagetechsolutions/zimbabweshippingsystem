-- Create only missing draft groups for already-approved, published FUTURE occurrences.
-- No historical shipment, invoice, payment, stop or period is rewritten.
do $$ declare d record; begin
 for d in select cs.route,cs.country,cs.id schedule_id,dt.pickup_on from public.route_collection_dates dt join public.collection_schedules cs on cs.id=dt.schedule_id
 where dt.published and dt.deleted_at is null and dt.pickup_on>=current_date and cs.approved and cs.deleted_at is null
 and not exists(select 1 from public.collection_runs g where g.route=cs.route and g.collection_date=dt.pickup_on)
 loop perform public.ensure_collection_run(d.route,d.pickup_on,d.schedule_id,d.country);end loop;
end $$;
create or replace function private.collection_dispatch_exceptions() returns jsonb language plpgsql security definer set search_path='' as $$
declare region text:=private.admin_workspace_region();
begin
 if auth.uid() is null or not (public.is_operations_admin() or coalesce(region in ('UK','Ireland'),false)) then raise exception 'Dispatch access required' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(x order by x->>'date',x->>'reference'),'[]') from (
  select jsonb_build_object('shipmentId',s.id,'reference',coalesce(s.customer_reference,s.tracking_number),'route',cs.route,'region',private.shipment_workspace_region(s),
   'date',s.metadata->'collection'->>'date','period',(select name from public.collection_periods where id=s.collection_period_id),
   'issue',case when cs.id is null then 'Collection route needs confirmation' when private.collection_business_region(cs.country) is distinct from private.shipment_workspace_region(s) then 'Country and schedule conflict'
   when d.id is null then 'No published collection occurrence' when d.collection_period_id is distinct from s.collection_period_id then 'Collection period does not match selected date'
   when s.collection_run_id is null then 'Booking missing its draft group' when g.schedule_id is distinct from s.collection_schedule_id or g.collection_date is distinct from d.pickup_on then 'Booking group does not match selected route/date' when dr.status='active' then 'Dispatch approval needed to add to active run' else 'Assigned draft run is missing this booking' end) x
  from public.shipments s left join public.collection_schedules cs on cs.id=s.collection_schedule_id
  left join public.route_collection_dates d on d.schedule_id=cs.id and d.pickup_on=public.parse_schedule_date(s.metadata->'collection'->>'date') and d.published and d.deleted_at is null
  left join public.collection_runs g on g.id=s.collection_run_id left join public.driver_runs dr on dr.id=g.driver_run_id
  where s.deleted_at is null and lower(coalesce(s.collection_status,''))<>'collected' and lower(coalesce(s.status,'')) in ('pending','confirmed','booking confirmed')
   and (region is null or region=private.shipment_workspace_region(s))
   and (cs.id is null or d.id is null or private.collection_business_region(cs.country) is distinct from private.shipment_workspace_region(s) or d.collection_period_id is distinct from s.collection_period_id or s.collection_run_id is null or g.schedule_id is distinct from s.collection_schedule_id or g.collection_date is distinct from d.pickup_on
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
