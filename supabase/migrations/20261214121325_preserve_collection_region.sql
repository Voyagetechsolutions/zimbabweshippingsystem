-- Validate direct updates too. The date/period trigger can skip an update that
-- only changes collection_run_id, including writes from older staff clients.
create function private.guard_collection_region()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  booking_region text;
  linked_region text;
begin
  if tg_op = 'UPDATE' and new.collection_schedule_id is not distinct from old.collection_schedule_id
    and new.collection_run_id is not distinct from old.collection_run_id then return new; end if;
  booking_region := coalesce(private.shipment_workspace_region(new), private.initial_shipment_workspace_region(new));
  if tg_op = 'INSERT' or new.collection_schedule_id is distinct from old.collection_schedule_id then
    if new.collection_schedule_id is not null then
      select private.collection_business_region(s.country) into linked_region
      from public.collection_schedules s where id = new.collection_schedule_id for share;
      if linked_region is null or linked_region is distinct from booking_region then
        raise exception 'The collection schedule must be in the booking''s saved region.';
      end if;
    end if;
  end if;
  if tg_op = 'INSERT' or new.collection_run_id is distinct from old.collection_run_id then
    if new.collection_run_id is not null then
      select private.collection_business_region(g.country) into linked_region
      from public.collection_runs g where id = new.collection_run_id and deleted_at is null for share;
      if linked_region is null or linked_region is distinct from booking_region then
        raise exception 'The collection group must be in the booking''s saved region.';
      end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger zzz_guard_collection_region before insert or update on public.shipments
for each row execute function private.guard_collection_region();

create function private.guard_collection_region_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare region text := private.collection_business_region(new.country);
begin
  if region is not distinct from private.collection_business_region(old.country) then return new; end if;
  if tg_table_name = 'collection_runs' then
    if exists(select 1 from public.shipments s where s.collection_run_id = old.id and s.deleted_at is null
      and private.shipment_workspace_region(s) is distinct from region) then
      raise exception 'Move bookings through dispatch before changing this collection group''s region.';
    end if;
  elsif exists(select 1 from public.collection_runs g where g.schedule_id = old.id and g.deleted_at is null
      and private.collection_business_region(g.country) is distinct from region)
    or exists(select 1 from public.shipments s where s.collection_schedule_id = old.id and s.deleted_at is null
      and private.shipment_workspace_region(s) is distinct from region) then
    raise exception 'This collection schedule has groups or bookings in its current region. Create a separate schedule for the other region.';
  end if;
  return new;
end;
$$;
create trigger guard_collection_group_country before update of country on public.collection_runs
for each row execute function private.guard_collection_region_change();
create trigger guard_collection_schedule_country before update of country on public.collection_schedules
for each row execute function private.guard_collection_region_change();

revoke all on function private.guard_collection_region(), private.guard_collection_region_change()
from public, anon, authenticated;

-- Count each workspace's own bookings even when a driver assignment needs review.
create or replace function public.collection_calendar(p_start date, p_end date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  workspace text := nullif(private.admin_workspace_region(), 'Company');
  groups jsonb;
  needs_review integer;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or workspace in ('UK','Ireland'),false) then
    raise exception 'Dispatch access required' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end - p_start not between 0 and 31 then
    raise exception 'Choose a calendar range of up to 32 days.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'date',g.collection_date,'route',g.route,
    'count',bookings.total,'status',case when workspace is not null and not private.regional_group_visible(g.id)
      then 'review' else coalesce(r.status,g.status) end,'driverRunId',r.id,
    'driverName',coalesce(nullif(btrim(p.full_name),''),p.email)) order by g.collection_date,g.route,g.id), '[]')
  into groups
  from public.collection_runs g
  left join public.driver_runs r on r.id = g.driver_run_id and r.status <> 'cancelled'
    and (workspace is null or private.regional_group_visible(g.id))
  left join public.profiles p on p.id = r.driver_id
  cross join lateral (
    select count(*)::integer as total from public.shipments s
    where s.collection_run_id = g.id and s.deleted_at is null
      and lower(coalesce(s.status,'')) not in ('cancelled','canceled')
      and (workspace is null or private.shipment_workspace_region(s) = workspace)
  ) bookings
  where g.deleted_at is null and g.status <> 'cancelled' and g.collection_date between p_start and p_end
    and (workspace is null or private.collection_business_region(g.country) = workspace)
    and (bookings.total > 0 or r.id is not null);

  select count(*)::integer into needs_review from public.shipments s
  where s.deleted_at is null and s.collection_run_id is null and s.created_at >= now() - interval '60 days'
    and lower(coalesce(s.status,'')) in ('pending','confirmed','booking confirmed','awaiting quote')
    and lower(coalesce(s.collection_status,'')) <> 'collected'
    and (workspace is null or private.shipment_workspace_region(s) = workspace);

  return jsonb_build_object('groups',groups,'needsReview',needs_review);
end;
$$;
revoke all on function public.collection_calendar(date,date) from public,anon;
grant execute on function public.collection_calendar(date,date) to authenticated;



-- Use saved group dates and ownership for the driver feed.
create or replace function public.driver_collection_feed(p_days integer default 7, p_start date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_start date := coalesce(p_start, current_date); v_result jsonb;
begin
  if not exists (select 1 from public.profiles where id = auth.uid()
    and coalesce(staff_active, true)
    and (is_admin or lower(role) in ('driver','admin','dispatcher','logistics','finance'))) then
    raise exception 'Active staff access required' using errcode = '42501';
  end if;
  if p_days is null or p_days < 1 or p_days > 21 or v_start < current_date - 1 or v_start > current_date + 21 then
    raise exception 'Choose a collection window of 1 to 21 days';
  end if;
  with bookings as (
    select s.*, coalesce(s.metadata->'sender', s.metadata->'senderDetails', '{}'::jsonb) sender,
      coalesce(g.collection_date, public.parse_schedule_date(s.metadata->'collection'->>'date'),
        public.parse_schedule_date(s.metadata->>'collectionDate'),
        case when s.metadata->'collection'->>'requiresConfirmation' is distinct from 'true'
          then public.parse_schedule_date(cs.pickup_date) end,
        (select min(public.parse_schedule_date(r.pickup_date)) from public.collection_schedules r
          where s.metadata->'collection'->>'requiresConfirmation' is distinct from 'true'
          and r.approved is not false and r.deleted_at is null
          and private.collection_business_region(r.country) = private.shipment_workspace_region(s)
          and nullif(trim(s.metadata->'collection'->>'route'),'') is not null
          and regexp_replace(upper(trim(r.route)), '\s+ROUTE$', '') = regexp_replace(upper(trim(s.metadata->'collection'->>'route')), '\s+ROUTE$', '')
          and public.parse_schedule_date(r.pickup_date) >= current_date)) pickup_day,
      cs.country schedule_country, g.route saved_route, private.shipment_workspace_region(s) workspace_region
    from public.shipments s
    left join public.collection_schedules cs on cs.id = s.collection_schedule_id
      and private.collection_business_region(cs.country) = private.shipment_workspace_region(s)
    left join public.collection_runs g on g.id = s.collection_run_id and g.deleted_at is null
      and private.collection_business_region(g.country) = private.shipment_workspace_region(s)
    where s.deleted_at is null and lower(coalesce(s.collection_status,'')) <> 'collected'
      and lower(coalesce(s.status,'')) not in ('collected','at warehouse','enroute to zimbabwe','delivered','cancelled','canceled')
  ), rows as (
    select b.pickup_day, jsonb_build_object(
      'shipmentId',b.id,'trackingNumber',b.tracking_number,'customerReference',b.customer_reference,
      'customerName',coalesce(nullif(trim(concat_ws(' ',b.sender->>'firstName',b.sender->>'lastName')),''),b.sender->>'name','Collection customer'),
      'phone',b.sender->>'phone','address',b.sender->>'address','city',coalesce(b.sender->>'city',''),
      'postcode',coalesce(b.sender->>'postcode',b.sender->>'postalCode',''),
      'country',coalesce(case b.workspace_region when 'UK' then 'United Kingdom' when 'Ireland' then 'Ireland' end,
        nullif(trim(b.sender->>'country'),''),b.schedule_country,b.metadata->'collection'->>'country'),
      'route',coalesce(b.saved_route,b.metadata->'collection'->>'route'),
      'goodsDescription',left(public.shipment_goods_summary(b.goods_description,b.metadata),400),
      'collectionStatus',b.collection_status,'latitude',b.pickup_latitude,'longitude',b.pickup_longitude,
      'stopId',case when c.driver_id = auth.uid() then c.stop_id end,
      'claimId',c.id,'claimStatus',case when c.status in ('claimed','en_route','arrived') then c.status else 'available' end,
      'claimedBy',coalesce(case when c.status in ('claimed','en_route','arrived') then c.driver_id end,b.assigned_driver_id),
      'claimedByName',p.full_name,'claimedAt',c.claimed_at) item
    from bookings b left join public.route_collection_claims c on c.shipment_id = b.id
    left join public.profiles p on p.id = c.driver_id
    where b.pickup_day >= v_start and b.pickup_day < v_start + p_days
      -- Known overseas origins are not pickups. Missing/legacy country fields
      -- remain usable when a collection date exists (e.g. a city in country).
      and lower(trim(coalesce(b.sender->>'country',''))) not in ('zimbabwe','zw','south africa','za')
  ), days as (
    select pickup_day, jsonb_build_object('date',pickup_day,
      -- Deduplicated on the suffix-stripped name. Bookings spell the same
      -- route both ways, so a plain `distinct` listed NORTHAMPTON and
      -- NORTHAMPTON ROUTE as two routes on the driver's own run.
      'routes',coalesce(jsonb_agg(distinct regexp_replace(upper(trim(item->>'route')), '\s*ROUTE$', ''))
                 filter (where nullif(trim(item->>'route'),'') is not null),'[]'::jsonb),
      'collections',jsonb_agg(item order by item->>'city',item->>'customerName')) payload
    from rows group by pickup_day
  ) select coalesce(jsonb_agg(payload order by pickup_day),'[]'::jsonb) into v_result from days;
  return v_result;
end $$;
revoke all on function public.driver_collection_feed(integer,date) from public, anon;
grant execute on function public.driver_collection_feed(integer,date) to authenticated;

notify pgrst, 'reload schema';
