-- Delivery planning is separate from origin collections. An origin warehouse
-- status or a Zimbabwe destination alone does not establish arrival in Zimbabwe.
create or replace function public.ready_for_zimbabwe_delivery(p_status text, p_metadata jsonb)
returns boolean language sql immutable set search_path = public as $$
  select lower(trim(coalesce(p_status,''))) in ('zim warehouse','in zimbabwe','out for delivery','ready for delivery')
    or (lower(trim(coalesce(p_status,'')))='at warehouse' and lower(trim(coalesce(
      p_metadata->'warehouse'->>'country',p_metadata->'warehouse'->>'location',
      p_metadata->>'currentLocation',p_metadata->>'current_location',''))) in ('zw','zim','zimbabwe'));
$$;

create or replace function public.admin_plan_delivery_run(
  p_driver_id uuid, p_date date, p_route text, p_shipment_ids uuid[],
  p_run_id uuid default null, p_replace boolean default false
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_run public.driver_runs%rowtype;
  v_ship public.shipments%rowtype;
  v_stop public.driver_run_stops%rowtype;
  v_id uuid; v_order integer; v_recipient jsonb; v_name text;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin(),false) then raise exception 'Operations access required'; end if;
  if p_date is null or p_date < current_date or nullif(trim(p_route),'') is null then raise exception 'Choose a route and a date today or later'; end if;
  if coalesce(array_length(p_shipment_ids,1),0)=0 then raise exception 'Select goods for delivery'; end if;
  if not exists(select 1 from public.profiles where id=p_driver_id
    and staff_active is distinct from false and not coalesce(on_leave,false)
    and ((role='driver' and (driver_type is null or driver_type in ('delivery','both')))
      or is_admin or role in ('admin','logistics'))) then raise exception 'Choose an active delivery driver'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_driver_id::text||p_date::text,0));
  if p_run_id is not null then
    select * into v_run from public.driver_runs where id=p_run_id for update;
    if not found or v_run.driver_id<>p_driver_id or v_run.run_date<>p_date then raise exception 'Run details changed; refresh and try again'; end if;
  else
    select * into v_run from public.driver_runs where driver_id=p_driver_id and run_date=p_date for update;
    if not found then
      insert into public.driver_runs(driver_id,run_date,status,run_type,route_name,created_by)
      values(p_driver_id,p_date,'planned','delivery',trim(p_route),auth.uid()) returning * into v_run;
    end if;
  end if;
  if v_run.run_type is distinct from 'delivery' then raise exception 'This driver already has a collection run on this date. Choose another driver or date'; end if;
  if v_run.status in ('completed','cancelled') then raise exception 'This delivery run is closed'; end if;
  update public.driver_runs set route_name=trim(p_route),updated_at=now() where id=v_run.id;
  select coalesce(max(stop_order),0) into v_order from public.driver_run_stops where run_id=v_run.id;
  for v_id in select distinct x from unnest(p_shipment_ids) x order by x loop
    select * into v_ship from public.shipments where id=v_id and deleted_at is null for update;
    if not found or not public.ready_for_zimbabwe_delivery(v_ship.status,v_ship.metadata) then raise exception 'Selected goods must have arrived in Zimbabwe and be awaiting delivery'; end if;
    if exists(select 1 from public.driver_run_stops s join public.driver_runs r on r.id=s.run_id
      where s.shipment_id=v_id and s.run_id<>v_run.id and s.stop_type='delivery'
        and s.status not in ('completed','failed') and r.status in ('planned','active')) then
      raise exception 'These goods are already assigned to another delivery run';
    end if;
    select * into v_stop from public.driver_run_stops where run_id=v_run.id and shipment_id=v_id;
    if found then
      if v_stop.status in ('completed','failed') then raise exception 'A selected delivery stop is closed'; end if;
      continue;
    end if;
    v_recipient := coalesce(v_ship.metadata->'recipientDetails',v_ship.metadata->'recipient',v_ship.metadata->'receiver','{}');
    v_name := coalesce(nullif(v_recipient->>'name',''),nullif(trim(concat_ws(' ',v_recipient->>'firstName',v_recipient->>'lastName')),''),'Delivery recipient');
    v_order := v_order+1;
    insert into public.driver_run_stops(run_id,shipment_id,stop_order,stop_type,status,address,recipient_name)
    values(v_run.id,v_id,v_order,'delivery','planned',coalesce(nullif(concat_ws(', ',nullif(v_recipient->>'address',''),nullif(v_recipient->>'city',''),nullif(coalesce(v_recipient->>'postcode',v_recipient->>'postalCode'),'')),''),v_ship.destination),v_name);
    update public.shipments set assigned_driver_id=p_driver_id,driver_status='planned',
      metadata=jsonb_set(coalesce(metadata,'{}'),'{delivery}',coalesce(metadata->'delivery','{}')||jsonb_build_object('date',to_char(p_date,'YYYY-MM-DD'),'plannedRunId',v_run.id,'route',trim(p_route)),true),updated_at=now() where id=v_id;
  end loop;
  if p_replace then
    if exists(select 1 from public.driver_run_stops where run_id=v_run.id and stop_type='delivery'
      and status in ('en_route','arrived') and not(shipment_id=any(p_shipment_ids))) then raise exception 'Deliveries already in progress cannot be removed'; end if;
    for v_stop in select * from public.driver_run_stops where run_id=v_run.id and stop_type='delivery'
      and status='planned' and not(shipment_id=any(p_shipment_ids)) for update loop
      perform public.remove_run_stop(v_stop.id);
      update public.shipments set metadata=jsonb_set(coalesce(metadata,'{}'),'{delivery}',coalesce(metadata->'delivery','{}')-'plannedRunId'-'date',true),updated_at=now() where id=v_stop.shipment_id;
    end loop;
  end if;
  return v_run.id;
end;
$$;
revoke all on function public.admin_plan_delivery_run(uuid,date,text,uuid[],uuid,boolean) from public,anon;
grant execute on function public.admin_plan_delivery_run(uuid,date,text,uuid[],uuid,boolean) to authenticated;
notify pgrst, 'reload schema';
