-- Identify the blocking shipment in the message existing Staff builds already show.
CREATE OR REPLACE FUNCTION public.admin_plan_collection_run(p_driver_id uuid, p_date date, p_route text, p_shipment_ids uuid[], p_run_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_run public.driver_runs%rowtype; v_ship public.shipments%rowtype; v_id uuid; v_order integer; v_stop public.driver_run_stops%rowtype; v_region text:=private.admin_workspace_region();
  v_conflict_run public.driver_runs%rowtype;
  v_sender jsonb;
  v_customer text;
  v_reference text;
  v_run_label text;
  v_next_step text;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or v_region in ('UK','Ireland'),false) then raise exception 'Operations access required'; end if;
  if p_date is null or p_date<current_date or nullif(trim(p_route),'') is null then raise exception 'Choose a route and a date today or later'; end if;
  if coalesce(array_length(p_shipment_ids,1),0)=0 then raise exception 'Select customers for this run'; end if;
  if v_region in ('UK','Ireland') and not exists(select 1 from public.collection_schedules
    where route=trim(p_route) and deleted_at is null and approved is distinct from false and private.collection_business_region(country)=v_region for share) then
    raise exception 'Route unavailable in your workspace' using errcode='42501';
  end if;
  if v_region in ('UK','Ireland') and not exists(select 1 from public.profiles
    where id=p_driver_id and role='driver' and coalesce(staff_active,true) and not coalesce(on_leave,false) and coalesce(driver_type,'both')<>'delivery') then
    raise exception 'Choose an active collection driver';
  end if;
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
  if v_region in ('UK','Ireland') and (
     (v_run.route_name is distinct from trim(p_route) and not exists(select 1 from public.collection_schedules
        where route=v_run.route_name and deleted_at is null and private.collection_business_region(country)=v_region))
     or exists(select 1 from public.driver_run_stops st join public.shipments s on s.id=st.shipment_id
       where st.run_id=v_run.id and private.shipment_workspace_region(s) is distinct from v_region)
  ) then raise exception 'Run unavailable in your workspace' using errcode='42501'; end if;
  update public.driver_runs set route_name=trim(p_route),updated_at=now() where id=v_run.id;
  select coalesce(max(stop_order),0) into v_order from public.driver_run_stops where run_id=v_run.id;
  for v_id in select distinct x from unnest(p_shipment_ids) x order by x loop
    select * into v_ship from public.shipments where id=v_id and deleted_at is null for update;
    if not found or lower(coalesce(v_ship.collection_status,''))='collected' or lower(coalesce(v_ship.status,'')) not in ('pending','confirmed','booking confirmed') then raise exception 'A selected shipment is no longer awaiting collection'; end if;
    if v_region in ('UK','Ireland') then
      perform private.assert_regional_shipment(v_id);
      if v_ship.collection_schedule_id is not null and not exists(select 1 from public.collection_schedules
        where id=v_ship.collection_schedule_id and route=trim(p_route)) then
        raise exception 'The selected shipment already has a different collection route';
      end if;
    end if;
    v_sender := coalesce(v_ship.metadata->'sender', v_ship.metadata->'senderDetails', v_ship.metadata->'sender_details', '{}'::jsonb);
    v_customer := coalesce(
      nullif(btrim(v_sender->>'name'),''),
      nullif(btrim(concat_ws(' ',v_sender->>'firstName',v_sender->>'lastName')),''),
      nullif(btrim(v_ship.metadata->>'customer_name'),''),
      'Customer'
    );
    v_reference := coalesce(nullif(btrim(v_ship.tracking_number),''), nullif(btrim(v_ship.customer_reference),''), v_ship.id::text);

    select r.* into v_conflict_run
    from public.driver_run_stops st
    join public.driver_runs r on r.id=st.run_id
    where st.shipment_id=v_id and st.run_id<>v_run.id
      and st.status not in ('completed','failed') and r.status in ('planned','active')
    order by (r.run_date>=current_date) desc, r.run_date desc, r.id
    limit 1;
    if found then
      v_run_label := case
        when v_region in ('UK','Ireland') and not private.regional_driver_run_visible(v_conflict_run.id)
          then 'another run'
        else concat_ws(' on ',coalesce(nullif(btrim(v_conflict_run.route_name),''),'another run'),
          to_char(v_conflict_run.run_date,'FMDD Mon YYYY'))
      end;
      v_next_step := case
        when v_conflict_run.run_date<current_date
          then 'Open Runs → Reschedule missed collections and search for this shipment reference.'
        else 'Check the existing run before adding this shipment to a new one.'
      end;
      raise exception '% (%) is still on %. %', v_customer, v_reference, v_run_label, v_next_step;
    end if;
    select * into v_stop from public.driver_run_stops where run_id=v_run.id and shipment_id=v_id;
    if found then
      if v_stop.status='failed' then
        raise exception '% (%) was missed on this run. Open Runs → Reschedule missed collections and choose a new date.', v_customer, v_reference;
      end if;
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
end $function$;
