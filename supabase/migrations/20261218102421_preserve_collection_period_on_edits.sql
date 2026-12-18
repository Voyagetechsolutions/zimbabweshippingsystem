-- Preserve collection_period_id and driver/run assignments on ordinary shipment edits.
-- Separate ordinary edits (pricing, receiver, sender name, images, notes) from route
-- and schedule revalidation, fix non-deterministic LIMIT 1 route selection, and
-- restore affected bookings whose collection_period_id was cleared.

begin;

create or replace function private.clean_collection_text(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_value is null then null
    when lower(btrim(p_value)) in (
      '', 'to be assigned', 'to be confirmed', 'not assigned',
      'not set', 'tbc', 'n/a', 'na', 'none', 'unknown', '-', '—'
    ) then null
    else btrim(p_value)
  end;
$$;

revoke all on function private.clean_collection_text(text) from public, anon, authenticated;

-- 1. Fix enforce_booking_postcode_route():
--    - Do not trigger route revalidation on placeholder normalization or non-address edits.
--    - Preserve collection_period_id on UPDATE even when no matching route is found.
--    - Order collection_schedules deterministically rather than arbitrary LIMIT 1.
create or replace function public.enforce_booking_postcode_route()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender jsonb;
  v_old_sender jsonb;
  v_postcode text;
  v_old_postcode text;
  v_country text;
  v_old_country text;
  v_city text;
  v_old_city text;
  v_route text;
  v_old_route text;
  v_new_route text;
  v_schedule public.collection_schedules%rowtype;
  v_supplied text;
  v_area text;
begin
  v_sender := coalesce(new.metadata->'sender', new.metadata->'senderDetails', '{}');
  v_postcode := coalesce(nullif(btrim(v_sender->>'postalCode'), ''), btrim(v_sender->>'postcode'), '');
  v_country := trim(coalesce(v_sender->>'country', new.metadata->'collection'->>'country', ''));
  v_city := trim(coalesce(v_sender->>'city', ''));

  if tg_op = 'UPDATE' then
    -- Never mutate collection assignments once a collection receipt is recorded.
    if coalesce(old.metadata->'collectionReceipt'->>'id', '') <> ''
       or lower(coalesce(old.metadata->'collection'->>'status', '')) = 'collected' then
      return new;
    end if;

    v_old_sender := coalesce(old.metadata->'sender', old.metadata->'senderDetails', '{}');
    v_old_postcode := coalesce(nullif(btrim(v_old_sender->>'postalCode'), ''), btrim(v_old_sender->>'postcode'), '');
    v_old_country := trim(coalesce(v_old_sender->>'country', old.metadata->'collection'->>'country', ''));
    v_old_city := trim(coalesce(v_old_sender->>'city', ''));
    v_old_route := private.clean_collection_text(old.metadata->'collection'->>'route');
    v_new_route := private.clean_collection_text(new.metadata->'collection'->>'route');

    if (upper(regexp_replace(v_postcode, '\s', '', 'g')) is not distinct from upper(regexp_replace(v_old_postcode, '\s', '', 'g')))
       and lower(v_country) is not distinct from lower(v_old_country)
       and (lower(v_country) not like '%ireland%' or lower(v_city) is not distinct from lower(v_old_city)) then
      -- Address did not change: ordinary edits (pricing, receiver, sender name, images)
      -- and placeholder cleanups must not revalidate or wipe the collection assignment.
      if new.collection_schedule_id is not distinct from old.collection_schedule_id
         and public.canonical_route_name(v_new_route) is not distinct from public.canonical_route_name(v_old_route) then
        return new;
      end if;

      -- Dispatch/operations staff may intentionally assign, override, or clear a route
      -- without changing the pickup address, while keeping the booking's period.
      if public.is_operations_admin() then
        return new;
      end if;

      if new.collection_schedule_id is null and v_new_route is null then
        new.collection_period_id := coalesce(old.collection_period_id, new.collection_period_id);
        return new;
      end if;
    end if;
  end if;

  v_area := substring(upper(regexp_replace(v_postcode, '[^A-Za-z0-9]', '', 'g')) from '^[A-Z]{1,2}');
  if lower(v_country) not like '%ireland%' and exists(
    select 1 from public.app_configuration c
    cross join lateral jsonb_array_elements_text(coalesce(c.value->'restrictedPrefixes', '[]')) p(prefix)
    where c.key = 'uk_route_coverage' and c.active and upper(p.prefix) = v_area
  ) then
    raise exception 'Pickup postcode: this address is outside our collection routes. Contact the team to arrange collection.';
  end if;

  v_route := public.collection_route_for_address(v_postcode, v_city, v_country);
  if v_route is null then
    -- Clear stale routing from unmapped addresses while keeping the pickup address
    -- and (on UPDATE) preserving the booking's collection period so it remains visible as unassigned.
    new.collection_schedule_id := null;
    new.collection_run_id := null;
    if tg_op = 'INSERT' then
      new.collection_period_id := null;
    else
      new.collection_period_id := coalesce(old.collection_period_id, new.collection_period_id);
    end if;
    new.metadata := jsonb_set(
      coalesce(new.metadata, '{}'),
      '{collection}',
      (coalesce(new.metadata->'collection', '{}') - 'route' - 'scheduleId' - 'date' - 'dateId') ||
      jsonb_build_object('route', null, 'scheduleId', null, 'date', null, 'dateId', null, 'routeConfirmationRequired', true),
      true
    );
    new.metadata := new.metadata - 'collectionRoute' - 'collectionDate';
    if jsonb_typeof(new.metadata->'bookingDraft') = 'object' then
      new.metadata := jsonb_set(
        new.metadata,
        '{bookingDraft}',
        (new.metadata->'bookingDraft') || jsonb_build_object('route', null, 'scheduleId', null, 'collectionDate', null, 'dateId', null)
      );
    end if;
    return new;
  end if;

  select * into v_schedule
  from public.collection_schedules cs
  where cs.route = public.canonical_route_name(v_route)
    and cs.deleted_at is null
    and (lower(coalesce(cs.country, '')) like '%ireland%') = (lower(v_country) like '%ireland%')
  order by
    (new.collection_schedule_id is not null and cs.id = new.collection_schedule_id) desc,
    cs.pickup_on asc nulls last,
    cs.id
  limit 1;

  if v_schedule.id is null then
    raise exception 'Collection area: no collection is available on %. Contact the team.', v_route;
  end if;

  v_supplied := public.canonical_route_name(private.clean_collection_text(new.metadata->'collection'->>'route'));
  if (new.collection_schedule_id is not null and new.collection_schedule_id <> v_schedule.id
      and (tg_op = 'INSERT' or new.collection_schedule_id is distinct from old.collection_schedule_id or v_supplied is distinct from v_schedule.route))
     or (v_supplied is not null and v_supplied <> v_schedule.route) then
    raise exception 'Collection route: this % belongs to %. Please choose a collection date on that route.',
      case when lower(v_country) like '%ireland%' then 'city or town' else 'postcode' end,
      v_schedule.route;
  end if;

  new.collection_schedule_id := v_schedule.id;
  new.metadata := jsonb_set(
    coalesce(new.metadata, '{}'),
    '{collection}',
    coalesce(new.metadata->'collection', '{}') || jsonb_build_object('route', v_schedule.route, 'scheduleId', v_schedule.id, 'routeConfirmationRequired', false),
    true
  );
  return new;
end;
$$;

revoke all on function public.enforce_booking_postcode_route() from public, anon, authenticated;

-- 2. Fix set_booking_period_from_date():
--    - Preserve collection_period_id, collection_run_id, assigned_driver_id, and driver_run_stops
--      whenever neither collection_schedule_id nor the parsed collection date changed.
--    - Never set collection_period_id := null on UPDATE when date/schedule is missing or cleared.
--    - Only fail planned driver_run_stops when an existing route/date was genuinely removed or moved.
create or replace function public.set_booking_period_from_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.route_collection_dates;
  cs public.collection_schedules;
  region text;
  old_region text;
  sender jsonb;
  old_sender jsonb;
  postcode text;
  old_postcode text;
  chosen date;
  old_chosen date;
  inferred_period uuid;
  route_changed boolean;
  date_changed boolean;
  country_changed boolean;
  postcode_changed boolean;
begin
  if tg_op = 'UPDATE'
     and new.metadata->'collection' is not distinct from old.metadata->'collection'
     and new.collection_schedule_id is not distinct from old.collection_schedule_id
     and new.metadata->'sender' is not distinct from old.metadata->'sender'
     and new.metadata->'senderDetails' is not distinct from old.metadata->'senderDetails'
     and new.metadata->'bookingDraft'->>'country' is not distinct from old.metadata->'bookingDraft'->>'country' then
    return new;
  end if;

  if tg_op = 'UPDATE' and (
    lower(coalesce(old.collection_status, '')) = 'collected'
    or exists(select 1 from public.collection_completion_receipts where shipment_id = old.id)
  ) then
    return new;
  end if;

  sender := coalesce(new.metadata->'sender', new.metadata->'senderDetails', '{}');
  postcode := upper(regexp_replace(coalesce(sender->>'postalCode', sender->>'postcode', ''), '\s', '', 'g'));
  region := coalesce(private.shipment_workspace_region(new), private.initial_shipment_workspace_region(new));

  if tg_op = 'UPDATE' then
    old_sender := coalesce(old.metadata->'sender', old.metadata->'senderDetails', '{}');
    old_postcode := upper(regexp_replace(coalesce(old_sender->>'postalCode', old_sender->>'postcode', ''), '\s', '', 'g'));
    old_region := coalesce(private.shipment_workspace_region(old), private.initial_shipment_workspace_region(old));
    country_changed :=
      (sender->>'country') is distinct from (old_sender->>'country')
      or (new.metadata->'bookingDraft'->>'country') is distinct from (old.metadata->'bookingDraft'->>'country');
    postcode_changed := postcode is distinct from old_postcode;
  else
    country_changed := true;
    postcode_changed := true;
  end if;

  if (tg_op = 'INSERT' or country_changed or new.collection_schedule_id is distinct from old.collection_schedule_id)
     and exists(
       select 1
       from (values (sender->>'country'), (new.metadata->'bookingDraft'->>'country')) country(value)
       where private.collection_business_region(value) is not null
         and private.collection_business_region(value) is distinct from region
     ) then
    raise exception 'Collection country conflicts with this booking workspace. Ask company administration to verify the country before changing its route.';
  end if;

  chosen := public.parse_schedule_date(new.metadata->'collection'->>'date');
  if tg_op = 'UPDATE' then
    old_chosen := public.parse_schedule_date(old.metadata->'collection'->>'date');
    route_changed := new.collection_schedule_id is distinct from old.collection_schedule_id;
    date_changed := chosen is distinct from old_chosen;

    -- If neither the schedule nor the parsed collection date changed, preserve all
    -- existing period, run, and driver assignments without failing stops.
    if not route_changed and not date_changed then
      if old.collection_period_id is not null and new.collection_period_id is null then
        new.collection_period_id := old.collection_period_id;
      end if;
      if old.collection_run_id is not null and new.collection_run_id is null then
        new.collection_run_id := old.collection_run_id;
      end if;
      if old.assigned_driver_id is not null and new.assigned_driver_id is null then
        new.assigned_driver_id := old.assigned_driver_id;
      end if;
      return new;
    end if;
  else
    route_changed := true;
    date_changed := true;
  end if;

  if (tg_op = 'INSERT' or postcode_changed or route_changed or date_changed) then
    if region = 'UK' and new.collection_schedule_id is not null and postcode <> ''
       and postcode !~ '^(GIR0AA|[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2})$' then
      raise exception 'Pickup postcode: enter a complete UK postcode, for example NN3 2RQ.';
    end if;
    if region = 'UK' and postcode ~ '^[AC-FHKNPRTV-Y][0-9]{2}[0-9AC-FHKNPRTV-Y]{4}$' then
      raise exception 'Collection country: this looks like an Irish Eircode. Select Ireland or correct the postcode.';
    end if;
    if region = 'Ireland' and postcode ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$' and postcode !~ '^BT' then
      raise exception 'Collection country: this is a UK postcode. Correct the country or postcode.';
    end if;
  end if;

  if new.collection_schedule_id is null or chosen is null then
    if tg_op = 'UPDATE' then
      -- Preserve existing collection_period_id so unassigned or unscheduled bookings
      -- remain visible in their collection period instead of vanishing from the staff app.
      new.collection_period_id := coalesce(old.collection_period_id, new.collection_period_id);

      -- Only unassign the run/driver or fail planned stops when a previously assigned
      -- schedule or date was genuinely removed or cleared.
      if (old.collection_schedule_id is not null and new.collection_schedule_id is null)
         or (old_chosen is not null and chosen is null) then
        if old.collection_run_id is not null then
          if exists(
            select 1 from public.driver_run_stops st
            join public.driver_runs r on r.id = st.run_id
            where st.shipment_id = new.id
              and st.status not in ('completed', 'failed')
              and r.status = 'active'
          ) then
            raise exception 'Dispatch must review removal from an active collection run.';
          end if;
          update public.driver_run_stops st
             set status = 'failed',
                 failure_reason = 'other',
                 failure_note = 'Collection requires a new route/date confirmation',
                 updated_at = now()
            from public.driver_runs r
           where r.id = st.run_id
             and r.status = 'planned'
             and st.shipment_id = new.id
             and st.status = 'planned';
        end if;
        new.collection_run_id := null;
        new.assigned_driver_id := null;
        new.metadata := jsonb_set(
          coalesce(new.metadata, '{}'),
          '{collection}',
          (coalesce(new.metadata->'collection', '{}') - 'dateId' - 'periodId') || jsonb_build_object('requiresConfirmation', true),
          true
        );
      end if;
      return new;
    end if;

    -- On INSERT with no route or date yet: clear run/driver and flag for review,
    -- while assigning an appropriate period if a collection date was provided.
    new.collection_run_id := null;
    new.assigned_driver_id := null;
    if new.collection_period_id is null and chosen is not null then
      select cp.id into inferred_period
      from public.collection_periods cp
      where cp.deleted_at is null
        and lower(btrim(cp.month)) = lower(btrim(to_char(chosen, 'FMMonth')))
        and cp.year = extract(year from chosen)::integer
      order by cp.created_at asc
      limit 1;
      if inferred_period is not null then
        new.collection_period_id := inferred_period;
      end if;
    end if;
    new.metadata := jsonb_set(
      coalesce(new.metadata, '{}'),
      '{collection}',
      (coalesce(new.metadata->'collection', '{}') - 'dateId' - 'periodId') || jsonb_build_object('requiresConfirmation', true),
      true
    );
    return new;
  end if;

  select * into cs from public.collection_schedules where id = new.collection_schedule_id and deleted_at is null;
  if not found or cs.approved is not true or private.collection_business_region(cs.country) is distinct from region then
    raise exception 'Collection schedule: select an approved route in the collection country.';
  end if;

  select * into d
  from public.route_collection_dates
  where schedule_id = cs.id
    and pickup_on = chosen
    and published
    and deleted_at is null
  order by
    (tg_op = 'UPDATE' and old.collection_period_id is not null and collection_period_id = old.collection_period_id) desc,
    created_at
  limit 1;

  if not found or d.collection_period_id is null then
    raise exception 'Collection date: this date is not published for the selected route. Choose an available date.';
  end if;

  if tg_op = 'UPDATE' and (route_changed or date_changed) then
    if exists(
      select 1 from public.driver_run_stops st
      join public.driver_runs r on r.id = st.run_id
      where st.shipment_id = new.id
        and st.status not in ('completed', 'failed')
        and r.status = 'active'
    ) then
      raise exception 'This collection run has started. Dispatch must confirm its transfer.';
    end if;
    update public.driver_run_stops st
       set status = 'failed',
           failure_reason = 'other',
           failure_note = 'Booking moved to another published collection',
           updated_at = now()
      from public.driver_runs r
     where st.run_id = r.id
       and st.shipment_id = new.id
       and r.status = 'planned'
       and st.status = 'planned';
    new.assigned_driver_id := null;
  end if;

  new.collection_period_id := d.collection_period_id;
  new.collection_run_id := public.ensure_collection_run(cs.route, chosen, cs.id, cs.country);
  new.metadata := jsonb_set(
    coalesce(new.metadata, '{}'),
    '{collection}',
    coalesce(new.metadata->'collection', '{}') || jsonb_build_object(
      'route', cs.route,
      'dateId', d.id,
      'periodId', d.collection_period_id,
      'serviceRegion', region,
      'validatedPostcode', postcode,
      'requiresConfirmation', false
    ),
    true
  );
  return new;
end;
$$;

revoke all on function public.set_booking_period_from_date() from public, anon, authenticated;

-- Restrict trigger firing to metadata and collection_schedule_id updates so status,
-- driver assignment, image/proof updates, or soft-deletes never trigger it.
drop trigger if exists zz_booking_period_from_date on public.shipments;
create trigger zz_booking_period_from_date
before insert or update of metadata, collection_schedule_id on public.shipments
for each row execute function public.set_booking_period_from_date();

-- 3. Make save_staff_shipment_details merge nested objects safely when partial patches are sent.
create or replace function public.save_staff_shipment_details(
  p_shipment_id uuid,
  p_patch jsonb,
  p_extra jsonb default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ship public.shipments%rowtype;
  v_invoice jsonb;
  v_meta jsonb;
  v_next_schedule_id uuid;
  v_route_name text;
  v_route_date date;
  v_region text;
begin
  if auth.uid() is null or not coalesce(
    public.is_operations_admin() or public.is_finance_staff() or coalesce(private.admin_workspace_region() in ('UK', 'Ireland'), false),
    false
  ) then
    raise exception 'Admin or finance access required';
  end if;

  select * into v_ship from public.shipments where id = p_shipment_id and deleted_at is null for update;
  if not found then
    raise exception 'Shipment not found';
  end if;

  p_patch := coalesce(p_patch, '{}'::jsonb);
  v_next_schedule_id := v_ship.collection_schedule_id;

  if coalesce(private.admin_workspace_region() in ('UK', 'Ireland'), false) then
    perform private.assert_regional_shipment(p_shipment_id);
    p_patch := p_patch - array(
      select key from jsonb_object_keys(p_patch) key
      where key not in ('sender', 'recipient', 'collection', 'invoice', 'pricing', 'confirmation')
    );
    if p_patch ? 'invoice' and nullif(v_ship.metadata->'invoice'->>'invoiceNumber', '') is null then
      p_patch := jsonb_set(p_patch, '{invoice}', jsonb_build_object(
        'currency', case when private.admin_workspace_region() = 'Ireland' then 'EUR' else 'GBP' end,
        'items', p_patch->'invoice'->'items'
      ));
    end if;
  end if;

  if p_patch ? 'invoice' and nullif(v_ship.metadata->'invoice'->>'invoiceNumber', '') is not null then
    v_invoice := public.save_shipment_invoice(p_shipment_id, p_patch->'invoice');
    p_patch := (p_patch - 'invoice') || jsonb_build_object('invoice', v_invoice);
  end if;

  -- Merge nested objects rather than replacing them with potentially stale client fields.
  v_meta := coalesce(v_ship.metadata, '{}'::jsonb) || p_patch;
  if p_patch ? 'collection' and jsonb_typeof(p_patch->'collection') = 'object' then
    v_meta := jsonb_set(
      v_meta,
      '{collection}',
      coalesce(v_ship.metadata->'collection', '{}'::jsonb) || (p_patch->'collection'),
      true
    );
    if (p_patch->'collection') ? 'route' then
      v_route_name := private.clean_collection_text(p_patch->'collection'->>'route');
      if v_route_name is null then
        v_next_schedule_id := null;
      elsif v_next_schedule_id is null
         or public.canonical_route_name(v_route_name) is distinct from public.canonical_route_name(private.clean_collection_text(v_ship.metadata->'collection'->>'route')) then
        v_region := coalesce(private.shipment_workspace_region(v_ship), private.initial_shipment_workspace_region(v_ship));
        v_route_date := public.parse_schedule_date(v_meta->'collection'->>'date');
        select cs.id into v_next_schedule_id
        from public.collection_schedules cs
        where cs.deleted_at is null
          and cs.approved is not false
          and public.canonical_route_name(cs.route) = public.canonical_route_name(v_route_name)
          and (v_region is null or private.collection_business_region(cs.country) = v_region)
        order by
          exists(
            select 1 from public.route_collection_dates d
            where d.schedule_id = cs.id and d.published and d.deleted_at is null
              and (v_route_date is null or d.pickup_on = v_route_date)
          ) desc,
          cs.pickup_on asc nulls last,
          cs.id
        limit 1;
        if v_next_schedule_id is null then
          raise exception 'Collection schedule: select an approved route in the collection country.';
        end if;
      end if;
    end if;
  end if;
  if p_patch ? 'sender' and jsonb_typeof(p_patch->'sender') = 'object' then
    v_meta := jsonb_set(
      v_meta,
      '{sender}',
      coalesce(v_ship.metadata->'sender', v_ship.metadata->'senderDetails', '{}'::jsonb) || (p_patch->'sender'),
      true
    );
  end if;
  if p_patch ? 'recipient' and jsonb_typeof(p_patch->'recipient') = 'object' then
    v_meta := jsonb_set(
      v_meta,
      '{recipient}',
      coalesce(v_ship.metadata->'recipient', v_ship.metadata->'recipientDetails', '{}'::jsonb) || (p_patch->'recipient'),
      true
    );
  end if;

  update public.shipments
     set metadata = v_meta,
         collection_schedule_id = v_next_schedule_id,
         origin = coalesce(p_extra->>'origin', origin),
         destination = coalesce(p_extra->>'destination', destination),
         goods_description = coalesce(p_extra->>'goods_description', goods_description),
         can_modify = coalesce((p_extra->>'can_modify')::boolean, can_modify),
         status = coalesce(p_extra->>'status', status),
         pickup_latitude = coalesce((p_extra->>'pickup_latitude')::float, pickup_latitude),
         pickup_longitude = coalesce((p_extra->>'pickup_longitude')::float, pickup_longitude),
         updated_at = now()
   where id = p_shipment_id
  returning * into v_ship;

  if coalesce(private.admin_workspace_region() in ('UK', 'Ireland'), false) then
    perform private.assert_regional_shipment(p_shipment_id);
  end if;

  insert into public.shipment_events(shipment_id, event_type, actor_id, details)
  values (v_ship.id, 'staff_booking_updated', auth.uid(), jsonb_build_object('fields', array(select jsonb_object_keys(p_patch))));

  return to_jsonb(v_ship);
end;
$$;

-- 4. Prevent update_customer_shipment from overwriting collection metadata with empty strings
--    or revalidating dates when collection details were not changed.
create or replace function public.update_customer_shipment(p_shipment_id uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ship public.shipments%rowtype;
  v_meta jsonb;
  v_invoice jsonb;
  v_draft jsonb;
  v_lines jsonb;
  v_terms jsonb;
  v_collection jsonb;
  v_requested jsonb;
  v_line jsonb;
  v_old_qty numeric;
  v_new_qty numeric;
  v_sender jsonb;
  v_recipient jsonb;
  v_paid numeric;
  v_route_arg text;
  v_date_arg text;
  v_schedule_arg text;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Invalid booking details'; end if;
  if auth.uid() is null then raise exception 'Sign in to edit your booking'; end if;
  select * into v_ship from public.shipments where id = p_shipment_id and user_id = auth.uid() and deleted_at is null for update;
  if not found then raise exception 'Booking not found'; end if;
  if lower(coalesce(v_ship.collection_status, '')) not in ('', 'awaiting collection')
     or lower(coalesce(v_ship.driver_status, '')) in ('en_route', 'arrived', 'collected', 'completed')
     or lower(v_ship.status) in ('collected', 'at warehouse', 'enroute to zimbabwe', 'in transit', 'zim warehouse', 'out for delivery', 'delivered', 'cancelled')
     or exists(select 1 from public.driver_run_stops where shipment_id = v_ship.id and status in ('en_route', 'arrived', 'completed')) then
    raise exception 'Collection has started. Contact the team for shipment changes; receiver contacts can still be corrected before delivery.';
  end if;

  v_meta := coalesce(v_ship.metadata, '{}');
  v_invoice := coalesce(v_meta->'invoice', '{}');
  v_route_arg := private.clean_collection_text(p->>'route');
  v_date_arg := private.clean_collection_text(p->>'collectionDate');
  v_schedule_arg := case
    when nullif(btrim(p->>'scheduleId'), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then btrim(p->>'scheduleId')
    else null
  end;

  v_collection := coalesce(v_meta->'collection', '{}') || jsonb_strip_nulls(jsonb_build_object(
    'route', v_route_arg,
    'date', v_date_arg,
    'scheduleId', v_schedule_arg
  ));

  if v_collection is distinct from coalesce(v_meta->'collection', '{}')
     and v_schedule_arg is not null
     and v_date_arg is not null
     and not exists(
       select 1 from public.route_collection_dates d
       where d.schedule_id = v_schedule_arg::uuid
         and d.pickup_on = public.parse_schedule_date(v_collection->>'date')
         and d.published
         and d.deleted_at is null
         and d.pickup_on >= current_date
     ) then
    raise exception 'Choose a published upcoming collection date';
  end if;

  if coalesce(nullif(trim(p->'recipient'->>'name'), ''), v_meta->'recipient'->>'name', '') = ''
     or coalesce(nullif(trim(p->'recipient'->>'phone'), ''), v_meta->'recipient'->>'phone', '') = '' then
    raise exception 'Receiver name and phone are required';
  end if;

  v_sender := coalesce(p->'sender', v_meta->'sender', v_meta->'senderDetails', '{}');
  if nullif(trim(coalesce(v_sender->>'firstName', '') || ' ' || coalesce(v_sender->>'lastName', '')), '') is not null then
    v_sender := v_sender || jsonb_build_object('name', trim(coalesce(v_sender->>'firstName', '') || ' ' || coalesce(v_sender->>'lastName', '')));
  end if;
  v_recipient := coalesce(p->'recipient', v_meta->'recipient', v_meta->'recipientDetails', '{}');
  if jsonb_typeof(v_sender) is distinct from 'object' or jsonb_typeof(v_recipient) is distinct from 'object' then
    raise exception 'Invalid contact details';
  end if;
  if nullif(trim(v_recipient->>'name'), '') is null or nullif(trim(v_recipient->>'phone'), '') is null then
    raise exception 'Receiver name and phone are required';
  end if;

  v_draft := coalesce(v_meta->'bookingDraft', '{}') || p || jsonb_build_object(
    'country', case when coalesce(v_sender->>'country', v_meta->'bookingDraft'->>'country', '') ilike '%ireland%' then 'Ireland' else 'United Kingdom' end
  );

  if p ? 'items' or p ? 'sealsRequested' or p ? 'purchaseDrums' or p ? 'deliveryMethod' or p ? 'deliveryAddressIds' then
    v_lines := public.reprice_booking_items(
      case when nullif(v_invoice->>'invoiceNumber', '') is not null
        and not exists(select 1 from jsonb_array_elements(coalesce(v_invoice->'items', '[]')) x where public.booking_line_key(x) = 'door_delivery')
      then v_draft || jsonb_build_object('deliveryMethod', 'self_collection') else v_draft end,
      v_invoice->'items'
    );
    if nullif(v_invoice->>'invoiceNumber', '') is not null then
      v_requested := v_lines;
      v_lines := coalesce(v_invoice->'items', '[]');
      for v_line in select jsonb_build_object('key', public.booking_line_key(x), 'quantity', sum(public.invoice_numeric(x->>'quantity'))) from jsonb_array_elements(v_lines) x group by public.booking_line_key(x) loop
        select coalesce(sum(public.invoice_numeric(x->>'quantity')), 0) into v_new_qty from jsonb_array_elements(v_requested) x where public.booking_line_key(x) = v_line->>'key';
        if v_new_qty < (v_line->>'quantity')::numeric then
          raise exception 'Existing invoiced quantities cannot be reduced. Contact the team for corrections.';
        end if;
      end loop;
      for v_line in select distinct on (public.booking_line_key(x)) x from jsonb_array_elements(v_requested) x order by public.booking_line_key(x) loop
        select coalesce(sum(public.invoice_numeric(x->>'quantity')), 0) into v_old_qty from jsonb_array_elements(v_invoice->'items') x where public.booking_line_key(x) = public.booking_line_key(v_line);
        select coalesce(sum(public.invoice_numeric(x->>'quantity')), 0) into v_new_qty from jsonb_array_elements(v_requested) x where public.booking_line_key(x) = public.booking_line_key(v_line);
        if v_new_qty > v_old_qty then
          v_lines := v_lines || jsonb_build_array(v_line || jsonb_build_object('quantity', v_new_qty - v_old_qty));
        end if;
      end loop;
      if v_lines is distinct from v_invoice->'items' and v_invoice->>'paid' = 'true' and public.invoice_paid_amount(v_invoice) = 0 then
        raise exception 'Contact the team to add items to this settled invoice.';
      end if;
    end if;
    v_invoice := v_invoice || jsonb_build_object('items', v_lines);
  end if;

  if nullif(v_invoice->>'invoiceNumber', '') is not null
     and coalesce(v_invoice->>'currency', 'GBP') <> (case when v_draft->>'country' = 'Ireland' then 'EUR' else 'GBP' end) then
    raise exception 'Contact the team to change collection country on an issued invoice.';
  end if;

  if nullif(v_invoice->>'invoiceNumber', '') is not null then
    v_paid := public.invoice_paid_amount(v_invoice);
    if v_paid > 0 then
      v_invoice := v_invoice || jsonb_build_object('paid', v_paid >= public.invoice_total(v_invoice) - 0.005);
    end if;
  end if;

  v_terms := public.collection_payment_terms(public.invoice_total(v_invoice), coalesce(p->>'paymentMethod', v_meta->'pricing'->>'paymentMethod'), v_invoice->>'currency');
  v_meta := v_meta || jsonb_build_object(
    'sender', v_sender,
    'senderDetails', v_sender,
    'recipient', v_recipient,
    'recipientDetails', v_recipient,
    'collection', v_collection,
    'bookingDraft', v_draft || jsonb_build_object('sender', v_sender, 'recipient', v_recipient),
    'purchasedDrums', public.normalize_drum_purchases(v_draft->'purchaseDrums'),
    'sealsRequested', coalesce(v_draft->'sealsRequested', v_meta->'sealsRequested', '0'),
    'invoice', v_invoice || jsonb_build_object('paymentTerms', v_terms->>'summary'),
    'shipment', coalesce(v_meta->'shipment', '{}') || jsonb_build_object('description', coalesce(p->>'goodsDescription', v_ship.goods_description)),
    'shipmentDetails', coalesce(v_meta->'shipmentDetails', '{}') || jsonb_build_object('description', coalesce(p->>'goodsDescription', v_ship.goods_description)),
    'pricing', coalesce(v_meta->'pricing', '{}') || jsonb_build_object(
      'paymentMethod', coalesce(p->>'paymentMethod', v_meta->'pricing'->>'paymentMethod'),
      'estimatedTotal', public.invoice_total(v_invoice),
      'paymentTerms', v_terms
    )
  );

  if p ? 'items' then
    v_meta := jsonb_set(v_meta, '{shipment}', coalesce(v_meta->'shipment', '{}') || jsonb_build_object(
      'drums', coalesce((v_draft->'items'->>'metal_drum')::integer, 0) + coalesce((v_draft->'items'->>'plastic_drum')::integer, 0),
      'boxes', coalesce((v_draft->'items'->>'trunk')::integer, 0)
    ), true);
    v_meta := jsonb_set(v_meta, '{shipmentDetails}', coalesce(v_meta->'shipmentDetails', '{}') || jsonb_build_object(
      'drumQuantity', v_meta->'shipment'->'drums',
      'includeDrums', (v_meta->'shipment'->>'drums')::integer > 0,
      'trunkQuantity', v_meta->'shipment'->'boxes',
      'includeTrunks', (v_meta->'shipment'->>'boxes')::integer > 0
    ), true);
  end if;

  update public.shipments
     set metadata = v_meta,
         origin = coalesce(p->>'origin', origin),
         destination = coalesce(p->>'destination', destination),
         goods_description = coalesce(p->>'goodsDescription', goods_description),
         seals_requested = coalesce((p->>'sealsRequested')::integer, seals_requested),
         collection_schedule_id = coalesce(v_schedule_arg::uuid, collection_schedule_id),
         updated_at = now()
   where id = v_ship.id;

  if nullif(v_invoice->>'invoiceNumber', '') is not null then
    update public.driver_invoices
       set line_items = v_invoice->'items',
           subtotal = public.invoice_subtotal(v_invoice),
           total = public.invoice_total(v_invoice),
           tax = greatest(0, public.invoice_total(v_invoice) - greatest(0, public.invoice_subtotal(v_invoice) - public.invoice_numeric(v_invoice->>'discount'))),
           status = public.driver_invoice_status(public.invoice_total(v_invoice), public.invoice_paid_amount(v_invoice), due_date),
           updated_at = now()
     where shipment_id = v_ship.id and voided_at is null;
  end if;

  insert into public.shipment_events(shipment_id, event_type, actor_id, details)
  values (v_ship.id, 'customer_booking_updated', auth.uid(), jsonb_build_object('fields', array(select jsonb_object_keys(p))));

  return jsonb_build_object('id', v_ship.id, 'updatedAt', now());
end;
$$;

revoke all on function public.update_customer_shipment(uuid, jsonb) from public, anon;
grant execute on function public.update_customer_shipment(uuid, jsonb) to authenticated;

-- Restore periods from saved collection evidence. A booking's creation month
-- does not establish when it was meant to be collected.
with recovered_periods as (
  select s.id, coalesce(
       -- 1. Published/known route_collection_dates matching schedule + collection date
       (
         select d.collection_period_id
         from public.route_collection_dates d
         where d.schedule_id = s.collection_schedule_id
           and d.pickup_on = public.parse_schedule_date(coalesce(s.metadata->'collection'->>'date', s.metadata->>'collectionDate'))
           and d.deleted_at is null
         order by d.published desc, d.created_at asc
         limit 1
       ),
       -- 2. Saved dateId inside metadata.collection
       (
         select d.collection_period_id
         from public.route_collection_dates d
         where (s.metadata->'collection'->>'dateId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           and d.id = (s.metadata->'collection'->>'dateId')::uuid
           and d.deleted_at is null
         limit 1
       ),
       -- 3. Saved periodId inside metadata.collection
       (
         select cp.id
         from public.collection_periods cp
         where (s.metadata->'collection'->>'periodId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           and cp.id = (s.metadata->'collection'->>'periodId')::uuid
           and cp.deleted_at is null
         limit 1
       ),
       -- 4. Linked collection_schedule's period
       (
         select cp.id
         from public.collection_schedules cs
         join public.collection_periods cp on cp.id = cs.collection_period_id and cp.deleted_at is null
         where cs.id = s.collection_schedule_id
           and cs.deleted_at is null
         limit 1
       ),
       -- 5. Linked collection_run or driver_run or collection date matched by month/year
       (
         select cp.id
         from public.collection_periods cp
         cross join lateral (
           select coalesce(
             (select g.collection_date from public.collection_runs g where g.id = s.collection_run_id and g.deleted_at is null),
             (select dr.run_date from public.driver_run_stops st join public.driver_runs dr on dr.id = st.run_id
              where st.shipment_id = s.id and st.stop_type = 'collection' and dr.status <> 'cancelled'
              order by st.created_at desc limit 1),
             public.parse_schedule_date(coalesce(s.metadata->'collection'->>'date', s.metadata->>'collectionDate'))
           ) as ref_date
         ) dates
         where dates.ref_date is not null
           and cp.deleted_at is null
           and lower(btrim(cp.month)) = lower(btrim(to_char(dates.ref_date, 'FMMonth')))
           and cp.year = extract(year from dates.ref_date)::integer
         order by cp.created_at asc
         limit 1
       )
     ) as period_id
   from public.shipments s
   where s.deleted_at is null
     and s.collection_period_id is null
     and lower(coalesce(s.status, '')) <> 'invoice only'
     and coalesce(s.metadata->>'recordType', '') <> 'invoice_only'
)
update public.shipments s
set collection_period_id = recovered.period_id
from recovered_periods recovered
where s.id = recovered.id and s.collection_period_id is null and recovered.period_id is not null;

commit;

notify pgrst, 'reload schema';
