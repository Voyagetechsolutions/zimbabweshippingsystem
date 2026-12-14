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
  'revision',md5(coalesce(string_agg(st.id::text||':'||st.stop_order||':'||st.status||':'||st.updated_at::text||coalesce(sh.metadata->'sender','{}')::text||coalesce(sh.pickup_latitude::text,'')||coalesce(sh.pickup_longitude::text,''),',' order by st.id),'')||r.status),
  'stops',coalesce(jsonb_agg(jsonb_build_object('stopId',st.id,'shipmentId',st.shipment_id,'stopOrder',st.stop_order,'status',st.status,
   'address',concat_ws(', ',coalesce(nullif(concat_ws(', ',sh.metadata->'sender'->>'address',sh.metadata->'sender'->>'city'),''),st.address),coalesce(sh.metadata->'sender'->>'postalCode',sh.metadata->'sender'->>'postcode'),case when private.shipment_workspace_region(sh)='Ireland' then 'Ireland' when private.shipment_workspace_region(sh)='UK' then 'United Kingdom' else sh.metadata->'sender'->>'country' end),'latitude',coalesce(sh.pickup_latitude,case when sh.pickup_address_verified is distinct from false then st.latitude end),'longitude',coalesce(sh.pickup_longitude,case when sh.pickup_address_verified is distinct from false then st.longitude end),'customerName',coalesce(nullif(concat_ws(' ',sh.metadata->'sender'->>'firstName',sh.metadata->'sender'->>'lastName'),''),sh.metadata->'sender'->>'name',sh.customer_reference,'Collection'),
   'trackingNumber',sh.tracking_number,'customerReference',sh.customer_reference,'phone',sh.metadata->'sender'->>'phone',
   'addressVerified',sh.pickup_address_verified,'geocodePrecision',sh.pickup_geocode_precision) order by st.stop_order,st.id) filter(where st.id is not null),'[]')) into result
 from public.driver_run_stops st join public.shipments sh on sh.id=st.shipment_id where st.run_id=r.id;
 return result;
end $$;

-- Reuse the existing priority/window/service-duration planner behind an optimistic revision check.
create or replace function private.optimise_driver_route_checked(p_run_id uuid,p_revision text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare snapshot jsonb; planning jsonb;
begin
 perform 1 from public.driver_runs where id=p_run_id for update;
 snapshot:=private.driver_route_snapshot(p_run_id);
 perform 1 from public.driver_run_stops where run_id=p_run_id order by id for update;
 snapshot:=private.driver_route_snapshot(p_run_id);
 if snapshot->>'revision' is distinct from p_revision then raise exception 'Dispatch changed this route. Refresh before optimizing.' using errcode='40001'; end if;
 planning:=public.driver_reoptimise_route(p_run_id,'driver_confirmed_optimisation');
 insert into public.audit_logs(user_id,action,entity_type,entity_id,details) values(auth.uid(),'OPTIMISE_DRIVER_ROUTE','driver_run',p_run_id,jsonb_build_object('before',snapshot->'stops','planning',planning));
 return private.driver_route_snapshot(p_run_id)||jsonb_build_object('planning',planning);
end $$;
revoke all on function private.optimise_driver_route_checked(uuid,text) from public,anon;
grant execute on function private.optimise_driver_route_checked(uuid,text) to authenticated;
create or replace function public.optimise_driver_route_checked(p_run_id uuid,p_revision text)
returns jsonb language sql security invoker set search_path='' as $$ select private.optimise_driver_route_checked(p_run_id,p_revision); $$;
revoke all on function public.optimise_driver_route_checked(uuid,text) from public,anon;
grant execute on function public.optimise_driver_route_checked(uuid,text) to authenticated;
notify pgrst,'reload schema';
