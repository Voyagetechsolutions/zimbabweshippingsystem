-- Give the original staff screens access to the same regional records as the
-- workspace APIs. Dedicated accounts retain their customer profile role.
create function private.regional_shipment_visible(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and exists (
    select from public.shipments s
    where s.id=p_id and private.shipment_workspace_region(s)=private.admin_workspace_region()
  );
$$;

create function private.regional_request_visible(p_kind text, p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and exists (
    select from private.customer_work_queue() q
    where q.kind=p_kind and q.id=p_id and q.region=private.admin_workspace_region()
  );
$$;

create function private.regional_driver_run_visible(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and exists (
    select from public.driver_runs r
    where r.id=p_id
      and (exists (select from public.driver_run_stops st where st.run_id=r.id)
        or (r.run_type is distinct from 'delivery' and exists (
          select from public.collection_schedules cs where cs.route=r.route_name and cs.deleted_at is null
            and private.collection_business_region(cs.country)=private.admin_workspace_region()
        )))
      and not exists (
        select from public.driver_run_stops st join public.shipments s on s.id=st.shipment_id
        where st.run_id=r.id and private.shipment_workspace_region(s) is distinct from private.admin_workspace_region()
      )
  );
$$;

create function private.regional_group_visible(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and exists (
    select from public.collection_runs r
    where r.id=p_id and private.collection_business_region(r.country)=private.admin_workspace_region()
      and (r.driver_run_id is null or private.regional_driver_run_visible(r.driver_run_id))
      and not exists (
        select from public.shipments s where s.collection_run_id=r.id and s.deleted_at is null
          and private.shipment_workspace_region(s) is distinct from private.admin_workspace_region()
      )
  );
$$;

revoke all on function private.admin_workspace_region(), private.collection_business_region(text),
  private.regional_shipment_visible(uuid), private.regional_request_visible(text,uuid),
  private.regional_driver_run_visible(uuid), private.regional_group_visible(uuid) from public,anon;
grant execute on function private.admin_workspace_region(), private.collection_business_region(text),
  private.regional_shipment_visible(uuid), private.regional_request_visible(text,uuid),
  private.regional_driver_run_visible(uuid), private.regional_group_visible(uuid) to authenticated;

do $$
declare
  v_table text;
  v_scope text;
begin
  for v_table,v_scope in select * from (values
    ('shipments', 'private.regional_shipment_visible(id)'),
    ('custom_quotes', 'private.regional_request_visible(''quote'',id)'),
    ('customer_requests', 'private.regional_request_visible(''enquiry'',id)'),
    ('support_tickets', 'private.regional_request_visible(''support'',id)'),
    ('driver_runs', 'private.regional_driver_run_visible(id)'),
    ('driver_run_stops', 'private.regional_driver_run_visible(run_id) and private.regional_shipment_visible(shipment_id)'),
    ('collection_runs', 'private.regional_group_visible(id)'),
    ('payments', 'private.regional_shipment_visible(shipment_id)'),
    ('receipts', 'private.regional_shipment_visible(shipment_id)'),
    ('driver_invoices', 'private.regional_shipment_visible(shipment_id)'),
    ('payment_proofs', 'private.regional_shipment_visible(shipment_id)'),
    ('shipment_events', 'private.regional_shipment_visible(shipment_id)'),
    ('delivery_notes', 'private.regional_shipment_visible(shipment_id)'),
    ('delivery_note_records', 'private.regional_shipment_visible(shipment_id)'),
    ('shipment_seals', 'private.regional_shipment_visible(shipment_id)'),
    ('driver_proofs', 'private.regional_shipment_visible(shipment_id)'),
    ('collection_completion_receipts', 'private.regional_shipment_visible(shipment_id)'),
    ('route_collection_claims', 'private.regional_shipment_visible(shipment_id)'),
    ('collection_slots', 'private.regional_shipment_visible(shipment_id)'),
    ('collection_schedules', 'private.collection_business_region(country)=(select private.admin_workspace_region()) and deleted_at is null and approved is distinct from false')
  ) as scope(table_name,predicate)
  loop
    execute format('drop policy if exists "Regional staff use workspace APIs" on public.%I',v_table);
    execute format('create policy "Regional staff read scoped data" on public.%I for select to authenticated using (%s)',v_table,v_scope);
    execute format('create policy "Regional staff read only their region" on public.%I as restrictive for select to authenticated using (not (select private.is_regional_staff_account()) or (%s))',v_table,v_scope);
    execute format('create policy "Regional staff use scoped insert APIs" on public.%I as restrictive for insert to authenticated with check (not (select private.is_regional_staff_account()))',v_table);
    execute format('create policy "Regional staff use scoped update APIs" on public.%I as restrictive for update to authenticated using (not (select private.is_regional_staff_account())) with check (not (select private.is_regional_staff_account()))', v_table);
    execute format('create policy "Regional staff use scoped delete APIs" on public.%I as restrictive for delete to authenticated using (not (select private.is_regional_staff_account()))', v_table);
  end loop;
end;
$$;

create policy "Regional staff see assigned drivers and dispatch candidates" on public.profiles
for select to authenticated using (
  (select private.admin_workspace_region()) in ('UK','Ireland')
  and (role='driver' )
);

-- Proofs are looked up by the registered storage path and parent shipment.
drop policy "Regional staff use workspace APIs for proofs" on storage.objects;
create policy "Regional staff read scoped proofs" on storage.objects for select to authenticated using (
  (bucket_id='driver-proofs' and exists (
    select from public.driver_proofs p where p.storage_path=objects.name and p.deleted_at is null
      and private.regional_shipment_visible(p.shipment_id)
  )) or (bucket_id='payment-proofs' and exists (
    select from public.payment_proofs p where p.storage_path=objects.name
      and private.regional_shipment_visible(p.shipment_id)
  ))
);
create policy "Regional staff read only scoped proofs" on storage.objects as restrictive for select to authenticated using (
  not (select private.is_regional_staff_account())
  or bucket_id not in ('custom-quotes','driver-proofs','payment-proofs')
  or (bucket_id='driver-proofs' and exists (
    select from public.driver_proofs p where p.storage_path=objects.name and p.deleted_at is null
      and private.regional_shipment_visible(p.shipment_id)
  )) or (bucket_id='payment-proofs' and exists (
    select from public.payment_proofs p where p.storage_path=objects.name
      and private.regional_shipment_visible(p.shipment_id)
  ))
);

-- Reuse the existing operations without granting access to the company role.

create or replace function public.collection_period_summary()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with scoped_shipments as (
    select * from public.shipments s where not (select private.is_regional_staff_account()) or private.regional_shipment_visible(s.id)
  ), scoped_schedules as (
    select * from public.collection_schedules cs where not (select private.is_regional_staff_account())
      or (private.collection_business_region(cs.country)=(select private.admin_workspace_region())
        and cs.deleted_at is null and cs.approved is distinct from false)
  )
  select case when not (public.is_operations_admin() or public.is_finance_staff() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false))
    then jsonb_build_object('error', 'Admin or finance access required')
    else coalesce((
      select jsonb_agg(row order by row->>'sortKey' desc)
      from (
        select jsonb_build_object(
          'periodId', p.id,
          'name', p.name,
          'month', p.month,
          'year', p.year,
          'status', p.status,
          -- Sorted by the period's last scheduled collection, not by its
          -- month name: `month` is text ("May", "June"), so anything
          -- alphabetical puts April after August. Periods with nothing
          -- scheduled yet fall back to their year.
          'sortKey', coalesce(
            to_char((select max(cs.pickup_on) from scoped_schedules cs
                     join public.collection_periods cp on cp.id = cs.collection_period_id
                     where lower(trim(coalesce(cp.month, ''))) = lower(trim(coalesce(p.month, '')))
                       and cp.year = p.year), 'YYYY-MM-DD'),
            lpad(coalesce(p.year, 0)::text, 4, '0') || '-00-00'),
          -- Routes are matched on month and year, not only on the period id.
          -- Live data has two September 2026 periods differing by nothing but
          -- capitalisation: one holds every booking and no schedule, the other
          -- every schedule and no booking. Matching on the id alone shows a
          -- period full of work as having no routes at all.
          'routes', coalesce((
            select jsonb_agg(distinct cs.route)
            from scoped_schedules cs
            join public.collection_periods cp on cp.id = cs.collection_period_id
            where lower(trim(coalesce(cp.month, ''))) = lower(trim(coalesce(p.month, '')))
              and cp.year = p.year
              and cs.route is not null and cs.deleted_at is null), '[]'::jsonb),
          'firstCollection', (
            select min(cs.pickup_on) from scoped_schedules cs
            join public.collection_periods cp on cp.id = cs.collection_period_id
            where lower(trim(coalesce(cp.month, ''))) = lower(trim(coalesce(p.month, '')))
              and cp.year = p.year),
          'lastCollection', (
            select max(cs.pickup_on) from scoped_schedules cs
            join public.collection_periods cp on cp.id = cs.collection_period_id
            where lower(trim(coalesce(cp.month, ''))) = lower(trim(coalesce(p.month, '')))
              and cp.year = p.year),
          'shipments', count(s.id),
          'collected', count(s.id) filter (where lower(coalesce(s.status, '')) in
            ('collected', 'at warehouse', 'enroute to zimbabwe', 'in transit', 'delivered')),
          -- Priced by the booking, not yet raised by anybody.
          'awaitingInvoice', count(s.id) filter (
            where s.id is not null
              and nullif(trim(coalesce(s.metadata->'invoice'->>'invoiceNumber', '')), '') is null),
          -- Totals per currency, never added together: a period routinely
          -- holds UK and Irish collections, and pounds plus euros is a number
          -- that is not money in either.
          'byCurrency', coalesce((
            select jsonb_agg(jsonb_build_object(
                     'currency', t.cur, 'invoiced', t.inv, 'paid', t.pd,
                     'outstanding', greatest(0, t.inv - t.pd))
                   order by t.inv desc)
            from (
              select coalesce(s2.metadata->'invoice'->>'currency', 'GBP') as cur,
                sum(coalesce((select sum(coalesce((i->>'quantity')::numeric,0) * coalesce((i->>'unitPrice')::numeric,0))
                     from jsonb_array_elements(case when jsonb_typeof(s2.metadata->'invoice'->'items')='array'
                                                    then s2.metadata->'invoice'->'items' else '[]'::jsonb end) i), 0)
                    - coalesce((s2.metadata->'invoice'->>'discount')::numeric, 0)) as inv,
                sum(coalesce((select sum(coalesce((pay->>'amount')::numeric,0))
                     from jsonb_array_elements(case when jsonb_typeof(s2.metadata->'invoice'->'payments')='array'
                                                    then s2.metadata->'invoice'->'payments' else '[]'::jsonb end) pay), 0)) as pd
              from scoped_shipments s2
              where s2.collection_period_id = p.id and s2.deleted_at is null
                -- A deleted invoice is not money owed. The screens filter it
                -- out, so a period total that still counted it disagreed with
                -- the list underneath it.
                and s2.metadata->'invoice'->>'deletedAt' is null
                -- Nor is one nobody has raised yet.
                and nullif(trim(coalesce(s2.metadata->'invoice'->>'invoiceNumber', '')), '') is not null
              group by 1
              having sum(coalesce((select sum(coalesce((i->>'quantity')::numeric,0) * coalesce((i->>'unitPrice')::numeric,0))
                     from jsonb_array_elements(case when jsonb_typeof(s2.metadata->'invoice'->'items')='array'
                                                    then s2.metadata->'invoice'->'items' else '[]'::jsonb end) i), 0)) > 0
            ) t), '[]'::jsonb),
          'invoiced', coalesce(sum(inv.total), 0),
          'paid', coalesce(sum(inv.paid), 0),
          'outstanding', greatest(0, coalesce(sum(inv.total), 0) - coalesce(sum(inv.paid), 0)),
          -- "Cleared" means nothing left to pay on that shipment.
          'cleared', count(s.id) filter (where inv.total > 0 and inv.paid >= inv.total - 0.005),
          'unpaid', count(s.id) filter (where inv.total > 0 and inv.paid <= 0.005),
          'currency', coalesce(max(inv.currency), 'GBP')
        ) as row
        from public.collection_periods p
        left join scoped_shipments s
          on s.collection_period_id = p.id and s.deleted_at is null
        left join lateral (
          select
            case when s.metadata->'invoice'->>'deletedAt' is not null
                   or nullif(trim(coalesce(s.metadata->'invoice'->>'invoiceNumber', '')), '') is null then 0 else
              coalesce((select sum(coalesce((i->>'quantity')::numeric,0) * coalesce((i->>'unitPrice')::numeric,0))
                        from jsonb_array_elements(case when jsonb_typeof(s.metadata->'invoice'->'items')='array'
                                                       then s.metadata->'invoice'->'items' else '[]'::jsonb end) i), 0)
              - coalesce((s.metadata->'invoice'->>'discount')::numeric, 0) end as total,
            case when s.metadata->'invoice'->>'deletedAt' is not null
                   or nullif(trim(coalesce(s.metadata->'invoice'->>'invoiceNumber', '')), '') is null then 0 else
              coalesce((select sum(coalesce((pay->>'amount')::numeric,0))
                        from jsonb_array_elements(case when jsonb_typeof(s.metadata->'invoice'->'payments')='array'
                                                       then s.metadata->'invoice'->'payments' else '[]'::jsonb end) pay), 0) end as paid,
            s.metadata->'invoice'->>'currency' as currency
        ) inv on true
        where p.deleted_at is null and (not (select private.is_regional_staff_account())
          or exists (select from scoped_shipments s3 where s3.collection_period_id=p.id and s3.deleted_at is null)
          or exists (select from scoped_schedules cs where cs.collection_period_id=p.id))
        group by p.id, p.name, p.month, p.year, p.status
      ) grouped
    ), '[]'::jsonb)
  end;
$$;

create or replace function public.bulk_update_shipments(
  p_ids uuid[],
  p_status text default null,
  p_collection_schedule_id uuid default null,
  p_collection_period_id uuid default null,
  p_clear_schedule boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  if not (public.is_operations_admin() or public.is_finance_staff() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then
    raise exception 'Admin or finance access required' using errcode = '42501';
  end if;
  if p_ids is null or array_length(p_ids, 1) is null then
    return jsonb_build_object('changed', 0);
  end if;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_shipment(id) from (select distinct unnest(p_ids) as id) selected order by id;
  end if;

  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and (p_collection_schedule_id is not null or coalesce(p_clear_schedule,false)) then
    raise exception 'Use the collection route action to change a route';
  end if;
  update public.shipments s set
    status = coalesce(nullif(trim(coalesce(p_status, '')), ''), s.status),
    collection_schedule_id = case
      when coalesce(p_clear_schedule, false) then null
      else coalesce(p_collection_schedule_id, s.collection_schedule_id) end,
    collection_period_id = coalesce(p_collection_period_id, s.collection_period_id),
    updated_at = now()
  where s.id = any(p_ids)
    and s.deleted_at is null;

  get diagnostics v_count = row_count;

  insert into public.audit_logs(user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'BULK_UPDATE', 'SHIPMENT', null,
          jsonb_build_object('count', v_count, 'status', p_status,
                             'scheduleId', p_collection_schedule_id,
                             'clearedSchedule', coalesce(p_clear_schedule, false),
                             'periodId', p_collection_period_id));

  return jsonb_build_object('changed', v_count);
end $$;

create or replace function public.period_schedules(p_period_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', cs.id, 'route', cs.route, 'country', cs.country, 'pickup_on', cs.pickup_on)
      order by cs.pickup_on nulls last, cs.route)
    from public.collection_schedules cs
    join public.collection_periods cp on cp.id = cs.collection_period_id
    join public.collection_periods target on target.id = p_period_id
    where lower(trim(coalesce(cp.month, ''))) = lower(trim(coalesce(target.month, '')))
      and cp.year = target.year
      and cs.deleted_at is null
    and (not (select private.is_regional_staff_account()) or (private.collection_business_region(cs.country)=(select private.admin_workspace_region())
      and cs.approved is distinct from false))
  ), '[]'::jsonb);
$$;

create or replace function public.collection_run_board(p_include_done boolean default false)
returns table (
  run_id uuid, route text, country text, collection_date date, status text,
  driver_run_id uuid, driver_name text,
  shipment_count integer, slots_chosen integer, needs_contact integer
) language sql stable security definer set search_path = public as $$
  select
    r.id, r.route, r.country, r.collection_date, r.status,
    r.driver_run_id,
    -- Not every staff profile has a name filled in, and a nameless driver
    -- must not read as no driver at all.
    (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p
      join public.driver_runs dr on dr.driver_id = p.id where dr.id = r.driver_run_id),
    (select count(*)::int from public.shipments s
      where s.collection_run_id = r.id and s.deleted_at is null),
    (select count(*)::int from public.shipments s
      join public.collection_slots cs on cs.shipment_id = s.id
      where s.collection_run_id = r.id and s.deleted_at is null and cs.requested_at is not null),
    (select count(*)::int from public.shipments s
      join public.collection_slots cs on cs.shipment_id = s.id
      where s.collection_run_id = r.id and s.deleted_at is null
        and cs.dispatch_set_at is not null
        and not cs.requested_flexible and cs.requested_at is not null
        and (cs.requested_start is distinct from cs.dispatch_start
          or cs.requested_end is distinct from cs.dispatch_end)
        and (cs.customer_informed_at is null or cs.customer_informed_at < cs.dispatch_set_at))
  from public.collection_runs r
  where (public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false))
    and (not (select private.is_regional_staff_account()) or private.regional_group_visible(r.id))
    and (p_include_done or r.status in ('planned', 'active'))

  union all

  -- Recent bookings whose postcode matched no route. These need a human, so
  -- they sit in the same list rather than in a screen nobody opens.
  select
    null::uuid, 'Unassigned', null, null, 'planned', null, null,
    (select count(*)::int from public.shipments s
      where s.deleted_at is null and s.collection_run_id is null
        and (not (select private.is_regional_staff_account()) or private.regional_shipment_visible(s.id))
        and lower(coalesce(s.status, '')) in ('booking confirmed', 'confirmed', 'pending')
        and s.created_at >= now() - interval '60 days'),
    0, 0
  where (public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false))

  union all

  -- Older pending bookings, counted but kept out of the working set. Most are
  -- abandoned; burying this week's real stragglers among a year of them was
  -- what made the flat list unusable in the first place.
  select
    null::uuid, 'Older than 60 days', null, null, 'planned', null, null,
    (select count(*)::int from public.shipments s
      where s.deleted_at is null and s.collection_run_id is null
        and (not (select private.is_regional_staff_account()) or private.regional_shipment_visible(s.id))
        and lower(coalesce(s.status, '')) in ('booking confirmed', 'confirmed', 'pending')
        and s.created_at < now() - interval '60 days'),
    0, 0
  where (public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false))

  order by 4 nulls last, 2
$$;

create or replace function public.collection_drivers(p_date date default null)
returns table (
  id uuid, full_name text, email text, driver_type text,
  on_leave boolean, stops_that_day integer, run_route text)
language sql stable security definer set search_path = public as $$
  select
    p.id, p.full_name, p.email, coalesce(p.driver_type, 'both'), coalesce(p.on_leave, false),
    coalesce((select count(*)::int from public.driver_run_stops st
               join public.driver_runs r on r.id = st.run_id
              where r.driver_id = p.id and r.run_date = p_date and r.status <> 'cancelled' and (not (select private.is_regional_staff_account()) or private.regional_driver_run_visible(r.id))), 0),
    (select r.route_name from public.driver_runs r
      where r.driver_id = p.id and r.run_date = p_date and r.status <> 'cancelled' and (not (select private.is_regional_staff_account()) or private.regional_driver_run_visible(r.id)) limit 1)
  from public.profiles p
  where (public.is_operations_admin() or (coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and p.role='driver'))
    and (lower(coalesce(p.role, '')) = 'driver' or p.is_admin = true
         or lower(coalesce(p.role, '')) in ('admin', 'logistics'))
    and coalesce(p.staff_active, true)
    and coalesce(p.driver_type, 'both') <> 'delivery'
  order by coalesce(p.on_leave, false), p.full_name
$$;

create or replace function public.assign_collection_run_driver(
  p_run_id uuid,
  p_driver_id uuid,
  p_vehicle text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_run public.collection_runs%rowtype;
  v_driver_run public.driver_runs%rowtype;
  v_driver_run_id uuid;
  v_order integer;
  v_added integer := 0;
  v_row record;
  v_sender jsonb;
begin
  if not (public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then raise exception 'Only dispatch can assign a driver'; end if;

  perform pg_advisory_xact_lock(hashtextextended('regional-run-assignment',0));
  select * into v_run from public.collection_runs where id = p_run_id for update;
  if not found then raise exception 'Collection group not found'; end if;

  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    if not private.regional_group_visible(p_run_id) then
      raise exception 'Collection group unavailable in your region' using errcode='42501';
    end if;
    if p_driver_id is not null and not exists (
      select from public.profiles p where p.id=p_driver_id and p.role='driver'
        and coalesce(p.staff_active,true) and not coalesce(p.on_leave,false)
        and coalesce(p.driver_type,'both') in ('both','pickup')
    ) then raise exception 'Choose an eligible collection driver'; end if;
  end if;

  -- Unassign.
  if p_driver_id is null then
    if v_run.driver_run_id is not null then
      update public.driver_runs set status = 'cancelled', updated_at = now()
       where id = v_run.driver_run_id and status <> 'completed';
      update public.shipments set assigned_driver_id = null
       where collection_run_id = p_run_id and deleted_at is null;
    end if;
    update public.collection_runs
       set driver_run_id = null, status = 'planned' where id = p_run_id;
    return jsonb_build_object('assigned', false, 'stops', 0);
  end if;

  -- A driver run is filed by date, so an undated group has nothing to file
  -- against. Publishing the route's date is the fix, and saying so is more use
  -- than a constraint violation.
  if v_run.collection_date is null then
    raise exception 'Publish a collection date for % before assigning a driver', v_run.route;
  end if;

  -- One run per driver per day is a database rule, so reuse theirs if it exists.
  if p_driver_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_driver_id::text||v_run.collection_date::text,0));
  end if;
  select * into v_driver_run from public.driver_runs
   where driver_id = p_driver_id and run_date = v_run.collection_date;

  if found then
    if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and (v_driver_run.run_type='delivery' or not private.regional_driver_run_visible(v_driver_run.id)) then
      raise exception 'This driver already has a run outside this collection group';
    end if;
    v_driver_run_id := v_driver_run.id;
    if v_driver_run.status = 'completed' then
      raise exception 'That driver has already completed their run for this day';
    end if;
    update public.driver_runs
       set route_name = coalesce(route_name, v_run.route),
           vehicle_label = coalesce(p_vehicle, vehicle_label),
           status = case when status = 'cancelled' then 'planned' else status end,
           updated_at = now()
     where id = v_driver_run_id;
  else
    insert into public.driver_runs (driver_id, run_date, status, run_type, route_name, vehicle_label, created_by)
    values (p_driver_id, v_run.collection_date, 'planned', 'pickup', v_run.route, p_vehicle, auth.uid())
    returning id into v_driver_run_id;
  end if;

  -- Moving the group to a different driver takes its existing stops along, so
  -- nothing has to be rebuilt and no stop is orphaned on the old run.
  if v_run.driver_run_id is not null and v_run.driver_run_id <> v_driver_run_id then
    update public.driver_run_stops st
       set run_id = v_driver_run_id,
           stop_order = st.stop_order
             + (select coalesce(max(stop_order), 0) from public.driver_run_stops where run_id = v_driver_run_id)
     where st.run_id = v_run.driver_run_id
       and st.shipment_id in (select id from public.shipments where collection_run_id = p_run_id)
       and st.status not in ('completed', 'failed');
    update public.driver_runs set status = 'cancelled', updated_at = now()
     where id = v_run.driver_run_id
       and not exists (select 1 from public.driver_run_stops where run_id = v_run.driver_run_id);
  end if;

  select coalesce(max(stop_order), 0) into v_order
    from public.driver_run_stops where run_id = v_driver_run_id;

  for v_row in
    select s.id, s.metadata, s.pickup_latitude, s.pickup_longitude,
           cs.requested_start, cs.requested_end, cs.requested_flexible, cs.requested_at
      from public.shipments s
      left join public.collection_slots cs on cs.shipment_id = s.id
     where s.collection_run_id = p_run_id
       and s.deleted_at is null
       and lower(coalesce(s.status, '')) in ('booking confirmed', 'confirmed', 'pending')
       and not exists (
         select 1 from public.driver_run_stops st
          where st.run_id = v_driver_run_id and st.shipment_id = s.id)
     -- Earliest promised window first; everyone without one after them.
     order by cs.requested_start nulls last, s.created_at
  loop
    v_sender := coalesce(v_row.metadata->'sender', v_row.metadata->'senderDetails', '{}'::jsonb);
    v_order := v_order + 1;

    insert into public.driver_run_stops (
      run_id, shipment_id, stop_order, stop_type, status, address, latitude, longitude,
      recipient_name, time_window_start, time_window_end)
    values (
      v_driver_run_id, v_row.id, v_order, 'collection', 'planned',
      nullif(btrim(concat_ws(', ',
        nullif(v_sender->>'address', ''), nullif(v_sender->>'city', ''),
        nullif(coalesce(v_sender->>'postalCode', v_sender->>'postcode'), ''))), ''),
      v_row.pickup_latitude, v_row.pickup_longitude,
      nullif(btrim(concat_ws(' ', v_sender->>'firstName', v_sender->>'lastName')), ''),
      case when v_row.requested_start is null then null
           else (v_run.collection_date + v_row.requested_start) at time zone 'UTC' end,
      case when v_row.requested_end is null then null
           else (v_run.collection_date + v_row.requested_end) at time zone 'UTC' end);

    -- Honour the customer's own window as the dispatch window. Identical to
    -- what they asked for, so this raises no "moved" flag and owes no call.
    if v_row.requested_at is not null and not v_row.requested_flexible
       and v_row.requested_start is not null then
      update public.collection_slots
         set dispatch_start = v_row.requested_start,
             dispatch_end = v_row.requested_end,
             dispatch_set_at = now(),
             dispatch_set_by = auth.uid()
       where shipment_id = v_row.id;
    end if;

    v_added := v_added + 1;
  end loop;

  update public.shipments set assigned_driver_id = p_driver_id
   where collection_run_id = p_run_id and deleted_at is null
     and lower(coalesce(status, '')) in ('booking confirmed', 'confirmed', 'pending');

  update public.collection_runs
     set driver_run_id = v_driver_run_id, status = 'active'
   where id = p_run_id;

  return jsonb_build_object(
    'assigned', true, 'driverRunId', v_driver_run_id, 'stopsAdded', v_added,
    'route', v_run.route, 'date', v_run.collection_date);
end $$;

create or replace function public.reassign_shipments_to_route(
  p_ids uuid[],
  p_collection_schedule_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_schedule public.collection_schedules%rowtype;
  v_ship public.shipments%rowtype;
  v_run_id uuid;
  v_pickup_on date;
  v_metadata jsonb;
  v_changed integer := 0;
begin
  if not (public.is_operations_admin() or public.is_finance_staff() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then
    raise exception 'Admin or finance access required' using errcode = '42501';
  end if;
  if p_ids is null or array_length(p_ids, 1) is null then
    return jsonb_build_object('changed', 0);
  end if;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_shipment(id) from (select distinct unnest(p_ids) as id) selected order by id;
  end if;

  if p_collection_schedule_id is not null then
    select * into v_schedule from public.collection_schedules
     where id = p_collection_schedule_id and deleted_at is null for share;
    if not found then raise exception 'The selected collection route no longer exists'; end if;
    if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and (v_schedule.approved is false
      or private.collection_business_region(v_schedule.country) is distinct from private.admin_workspace_region()) then
      raise exception 'Route unavailable in your region' using errcode='42501';
    end if;
  end if;

  -- Dispatch must release a collection that a driver has already started.
  if exists (
    select 1 from public.driver_run_stops st
     where st.shipment_id = any(p_ids) and st.stop_type = 'collection'
       and st.status in ('en_route', 'arrived')
  ) then
    raise exception 'A selected collection is already in progress. Release it from the driver before changing its route.';
  end if;

  for v_ship in
    select * from public.shipments
     where id = any(p_ids) and deleted_at is null for update
  loop
    -- Selecting the route it already has is a no-op. In particular, do not
    -- tear down a valid planned driver stop merely because dispatch tapped the
    -- current option again. A null schedule with stale route data is not a
    -- no-op: that is precisely the legacy state this migration repairs.
    if p_collection_schedule_id is not null
       and v_ship.collection_schedule_id = p_collection_schedule_id then
      continue;
    end if;
    if p_collection_schedule_id is null
       and v_ship.collection_schedule_id is null
       and v_ship.collection_run_id is null
       and coalesce(v_ship.metadata->'collection'->>'route', v_ship.metadata->>'collectionRoute', v_ship.metadata->>'route') is null then
      continue;
    end if;

    -- Preserve the history while taking the shipment off the old driver's work.
    update public.route_collection_claims
       set status = 'released', released_at = now(),
           issue_reason = case when p_collection_schedule_id is null
             then 'Removed from collection route' else 'Moved to another collection route' end,
           updated_at = now()
     where shipment_id = v_ship.id and status in ('claimed', 'planned');

    update public.driver_run_stops
       set status = 'failed', failure_reason = 'route_reassigned',
           failure_note = case when p_collection_schedule_id is null
             then 'Removed from collection route by dispatch'
             else 'Moved to another collection route by dispatch' end,
           failed_at = coalesce(failed_at, now()), updated_at = now()
     where shipment_id = v_ship.id and stop_type = 'collection' and status = 'planned';

    -- Older screens fall back to these metadata keys. Remove them before
    -- writing the new canonical route so "unassign" cannot reveal the old one.
    v_metadata := coalesce(v_ship.metadata, '{}'::jsonb)
      #- '{collection,route}' #- '{collection,scheduleId}'
      #- '{collectionRoute}' #- '{route}';

    if p_collection_schedule_id is null then
      v_run_id := null;
    else
      v_pickup_on := coalesce(
        v_schedule.pickup_on,
        public.parse_schedule_date(v_ship.metadata->'collection'->>'date')
      );
      v_run_id := public.ensure_collection_run(
        v_schedule.route, v_pickup_on, v_schedule.id, v_schedule.country
      );
      v_metadata := jsonb_set(
        v_metadata, '{collection}',
        coalesce(v_metadata->'collection', '{}'::jsonb)
          || jsonb_build_object('route', v_schedule.route, 'scheduleId', v_schedule.id), true
      ) || jsonb_build_object('collectionRoute', v_schedule.route);
      if v_pickup_on is not null then
        v_metadata := jsonb_set(v_metadata, '{collection,date}', to_jsonb(v_pickup_on::text), true);
      end if;
    end if;

    update public.shipments
       set collection_schedule_id = p_collection_schedule_id,
           collection_run_id = v_run_id,
           assigned_driver_id = null, driver_status = 'available',
           metadata = v_metadata, updated_at = now()
     where id = v_ship.id;

    if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
      perform private.assert_regional_shipment(v_ship.id);
    end if;

    insert into public.shipment_events(
      shipment_id, event_type, previous_status, new_status, actor_id, details
    ) values (
      v_ship.id,
      case when p_collection_schedule_id is null
        then 'collection_route_removed' else 'collection_route_reassigned' end,
      coalesce(v_ship.collection_schedule_id::text, v_ship.metadata->'collection'->>'route'),
      coalesce(p_collection_schedule_id::text, 'unassigned'), auth.uid(),
      jsonb_build_object('previousScheduleId', v_ship.collection_schedule_id,
        'scheduleId', p_collection_schedule_id,
        'route', case when p_collection_schedule_id is null then null else v_schedule.route end,
        'collectionRunId', v_run_id)
    );
    v_changed := v_changed + 1;
  end loop;

  insert into public.audit_logs(user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'REASSIGN_SHIPMENT_ROUTE', 'SHIPMENT', null,
    jsonb_build_object('ids', to_jsonb(p_ids), 'count', v_changed,
      'scheduleId', p_collection_schedule_id,
      'route', case when p_collection_schedule_id is null then null else v_schedule.route end));

  return jsonb_build_object('changed', v_changed, 'scheduleId', p_collection_schedule_id,
    'route', case when p_collection_schedule_id is null then null else v_schedule.route end);
end $$;

create or replace function public.save_staff_shipment_details(p_shipment_id uuid,p_patch jsonb,p_extra jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_ship public.shipments%rowtype;v_invoice jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or public.is_finance_staff() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false),false) then raise exception 'Admin or finance access required'; end if;
  select * into v_ship from public.shipments where id=p_shipment_id and deleted_at is null for update;
  if not found then raise exception 'Shipment not found'; end if;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_shipment(p_shipment_id);
    p_patch := coalesce(p_patch,'{}') - array(
      select key from jsonb_object_keys(coalesce(p_patch,'{}')) key
      where key not in ('sender','recipient','collection','invoice','pricing','confirmation')
    );
    if p_patch ? 'invoice' and nullif(v_ship.metadata->'invoice'->>'invoiceNumber','') is null then
      p_patch := jsonb_set(p_patch,'{invoice}',jsonb_build_object(
        'currency',case when private.admin_workspace_region()='Ireland' then 'EUR' else 'GBP' end,
        'items',p_patch->'invoice'->'items'));
    end if;
  end if;
  if p_patch ? 'invoice' and nullif(v_ship.metadata->'invoice'->>'invoiceNumber','') is not null then
    v_invoice:=public.save_shipment_invoice(p_shipment_id,p_patch->'invoice');
    p_patch:=(p_patch-'invoice')||jsonb_build_object('invoice',v_invoice);
  end if;
  update public.shipments set metadata=coalesce(metadata,'{}')||p_patch,
    origin=coalesce(p_extra->>'origin',origin),destination=coalesce(p_extra->>'destination',destination),
    goods_description=coalesce(p_extra->>'goods_description',goods_description),
    can_modify=coalesce((p_extra->>'can_modify')::boolean,can_modify),status=coalesce(p_extra->>'status',status),
    pickup_latitude=coalesce((p_extra->>'pickup_latitude')::float,pickup_latitude),pickup_longitude=coalesce((p_extra->>'pickup_longitude')::float,pickup_longitude),
    updated_at=now() where id=p_shipment_id returning * into v_ship;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_shipment(p_shipment_id);
  end if;
  insert into public.shipment_events(shipment_id,event_type,actor_id,details) values(v_ship.id,'staff_booking_updated',auth.uid(),jsonb_build_object('fields',array(select jsonb_object_keys(p_patch))));
  return to_jsonb(v_ship);
end $$;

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
  if auth.uid() is null or not coalesce(public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false),false) then raise exception 'Operations access required'; end if;
  if p_date is null or p_date < current_date or nullif(trim(p_route),'') is null then raise exception 'Choose a route and a date today or later'; end if;
  if coalesce(array_length(p_shipment_ids,1),0)=0 then raise exception 'Select goods for delivery'; end if;
  if not exists(select 1 from public.profiles where id=p_driver_id
    and staff_active is distinct from false and not coalesce(on_leave,false)
    and ((role='driver' and (driver_type is null or driver_type in ('delivery','both')))
      or is_admin or role in ('admin','logistics'))) then raise exception 'Choose an active delivery driver'; end if;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and not exists (
    select from public.profiles p where p.id=p_driver_id and p.role='driver'
      and coalesce(p.staff_active,true) and not coalesce(p.on_leave,false)
      and coalesce(p.driver_type,'both') in ('both','delivery')
  ) then raise exception 'Choose an active delivery driver'; end if;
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
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and not private.regional_driver_run_visible(v_run.id)
    and (p_run_id is not null or v_run.created_by is distinct from auth.uid()
      or exists (select from public.driver_run_stops st where st.run_id=v_run.id)) then
    raise exception 'Run unavailable in your region' using errcode='42501';
  end if;
  update public.driver_runs set route_name=trim(p_route),updated_at=now() where id=v_run.id;
  select coalesce(max(stop_order),0) into v_order from public.driver_run_stops where run_id=v_run.id;
  for v_id in select distinct x from unnest(p_shipment_ids) x order by x loop
    select * into v_ship from public.shipments where id=v_id and deleted_at is null for update;
    if not found or not public.ready_for_zimbabwe_delivery(v_ship.status,v_ship.metadata) then raise exception 'Selected goods must have arrived in Zimbabwe and be awaiting delivery'; end if;
    if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
      perform private.assert_regional_shipment(v_id);
    end if;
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
      -- Completed collection history must not keep a removed delivery assigned.
      update public.shipments set assigned_driver_id=null,driver_status=null,updated_at=now()
      where id=v_stop.shipment_id and assigned_driver_id=v_run.driver_id and not exists(
        select 1 from public.driver_run_stops s join public.driver_runs r on r.id=s.run_id
        where s.shipment_id=v_stop.shipment_id and s.status not in ('completed','failed') and r.status in ('planned','active'));

      update public.shipments set metadata=jsonb_set(coalesce(metadata,'{}'),'{delivery}',coalesce(metadata->'delivery','{}')-'plannedRunId'-'date',true),updated_at=now() where id=v_stop.shipment_id;
    end loop;
  end if;
  return v_run.id;
end;
$$;

create or replace function public.reassign_run_driver(p_run_id uuid, p_driver_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_run public.driver_runs%rowtype; v_target public.driver_runs%rowtype; v_moved integer := 0;
begin
  if not (public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then raise exception 'Admin access required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('regional-run-assignment',0));
  select * into v_run from public.driver_runs where id = p_run_id for update;
  if not found then raise exception 'Run not found'; end if;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and not private.regional_driver_run_visible(p_run_id) then
    raise exception 'Run unavailable in your region' using errcode='42501';
  end if;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and not exists (
    select from public.profiles p where p.id=p_driver_id and p.role='driver'
      and coalesce(p.staff_active,true) and not coalesce(p.on_leave,false)
      and coalesce(p.driver_type,'both') in ('both',coalesce(v_run.run_type,'pickup'))
  ) then raise exception 'Choose an eligible driver'; end if;
  if v_run.status = 'completed' then raise exception 'This run is already completed'; end if;

  select * into v_target from public.driver_runs where driver_id = p_driver_id and run_date = v_run.run_date;
  if found and v_target.id <> v_run.id then
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and (not private.regional_driver_run_visible(v_target.id) or v_run.run_type is distinct from v_target.run_type) then
    raise exception 'Run unavailable in your region' using errcode='42501';
  end if;
    update public.driver_run_stops set run_id = v_target.id,
      stop_order = stop_order + (select coalesce(max(stop_order), 0) from public.driver_run_stops where run_id = v_target.id)
    where run_id = v_run.id;
    get diagnostics v_moved = row_count;
    update public.driver_runs set status = 'cancelled', updated_at = now() where id = v_run.id;
    update public.driver_runs set route_name = coalesce(v_run.route_name, route_name), updated_at = now() where id = v_target.id;
    update public.shipments set assigned_driver_id = p_driver_id
    where id in (select shipment_id from public.driver_run_stops where run_id = v_target.id);
    return jsonb_build_object('runId', v_target.id, 'movedStops', v_moved, 'merged', true);
  end if;

  update public.driver_runs set driver_id = p_driver_id, updated_at = now() where id = p_run_id;
  update public.shipments set assigned_driver_id = p_driver_id
  where id in (select shipment_id from public.driver_run_stops where run_id = p_run_id);
  insert into public.audit_logs(user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'REASSIGN_RUN', 'DRIVER_RUN', p_run_id, jsonb_build_object('driverId', p_driver_id));
  return jsonb_build_object('runId', p_run_id, 'merged', false);
end $$;

create or replace function public.remove_run_stop(p_stop_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_stop public.driver_run_stops%rowtype;
begin
  if not (public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then raise exception 'Admin access required'; end if;
  select * into v_stop from public.driver_run_stops where id = p_stop_id for update;
  if not found then raise exception 'Stop not found'; end if;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and not private.regional_driver_run_visible(v_stop.run_id) then
    raise exception 'Run unavailable in your region' using errcode='42501';
  end if;
  if v_stop.status = 'completed' then raise exception 'A completed stop cannot be removed'; end if;
  delete from public.driver_run_stops where id = p_stop_id;
  update public.shipments set assigned_driver_id = null, driver_status = null, updated_at = now()
  where id = v_stop.shipment_id
    and not exists (select 1 from public.driver_run_stops where shipment_id = v_stop.shipment_id and status <> 'failed');
  insert into public.audit_logs(user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'REMOVE_STOP', 'DRIVER_RUN_STOP', p_stop_id,
          jsonb_build_object('shipmentId', v_stop.shipment_id, 'runId', v_stop.run_id));
  return jsonb_build_object('removed', true, 'shipmentId', v_stop.shipment_id);
end $$;

create or replace function public.reorder_run_stop(p_stop_id uuid, p_direction text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_stop public.driver_run_stops%rowtype;
  v_other public.driver_run_stops%rowtype;
  v_park integer;
begin
  if not (public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then raise exception 'Admin access required'; end if;
  if p_direction not in ('up', 'down') then raise exception 'Direction must be up or down'; end if;

  select * into v_stop from public.driver_run_stops where id = p_stop_id;
  if not found then raise exception 'Stop not found'; end if;
  perform 1 from public.driver_runs where id = v_stop.run_id for update;
  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and not private.regional_driver_run_visible(v_stop.run_id) then
    raise exception 'Run unavailable in your region' using errcode='42501';
  end if;
  select * into v_stop from public.driver_run_stops where id = p_stop_id for update;
  if v_stop.status in ('completed', 'failed') then
    raise exception 'A completed or failed stop cannot be moved';
  end if;

  if p_direction = 'up' then
    select * into v_other from public.driver_run_stops
    where run_id = v_stop.run_id and stop_order < v_stop.stop_order
      and status not in ('completed', 'failed')
    order by stop_order desc limit 1 for update;
  else
    select * into v_other from public.driver_run_stops
    where run_id = v_stop.run_id and stop_order > v_stop.stop_order
      and status not in ('completed', 'failed')
    order by stop_order asc limit 1 for update;
  end if;
  if not found then return jsonb_build_object('moved', false, 'reason', 'already at the end'); end if;

  select coalesce(max(stop_order), 0) + 1 into v_park from public.driver_run_stops where run_id = v_stop.run_id;
  update public.driver_run_stops set stop_order = v_park, updated_at = now() where id = v_stop.id;
  update public.driver_run_stops set stop_order = v_stop.stop_order, updated_at = now() where id = v_other.id;
  update public.driver_run_stops set stop_order = v_other.stop_order, updated_at = now() where id = v_stop.id;

  insert into public.audit_logs(user_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'REORDER_STOP', 'DRIVER_RUN_STOP', v_stop.id,
          jsonb_build_object('runId', v_stop.run_id, 'from', v_stop.stop_order, 'to', v_other.stop_order));

  return jsonb_build_object('moved', true, 'stopOrder', v_other.stop_order);
end $function$;

create function private.regional_manual_booking(p_booking jsonb, p_payment jsonb, p_receipt jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_region text := private.admin_workspace_region();
  v_currency text := case when v_region='Ireland' then 'EUR' else 'GBP' end;
  v_booking public.shipments := jsonb_populate_record(null::public.shipments,p_booking);
  v_payment public.payments := jsonb_populate_record(null::public.payments,p_payment);
  v_receipt public.receipts := jsonb_populate_record(null::public.receipts,p_receipt);
  v_shipment_id uuid;
  v_payment_id uuid;
begin
  if not coalesce(v_region in ('UK','Ireland'),false)
    or private.collection_business_region(v_booking.metadata->'sender'->>'country') is distinct from v_region
    or v_booking.status is null or v_booking.status not in ('Pending','Awaiting Quote')
    or v_payment.amount is null or v_payment.amount<0 or v_payment.currency is distinct from v_currency then
    raise exception 'Booking or payment details are invalid for your region' using errcode='42501';
  end if;

  if v_booking.customer_id is not null and not exists (
    select from public.shipments s where s.customer_id=v_booking.customer_id
      and s.deleted_at is null and private.shipment_workspace_region(s)=v_region
  ) then raise exception 'Customer unavailable in your region' using errcode='42501'; end if;

  insert into public.shipments(tracking_number,customer_id,origin,destination,status,goods_description,metadata,can_modify,can_cancel)
  values(v_booking.tracking_number,v_booking.customer_id,v_booking.origin,v_booking.destination,v_booking.status,
    v_booking.goods_description,v_booking.metadata,true,true) returning id into v_shipment_id;
  perform private.assert_regional_shipment(v_shipment_id);

  insert into public.payments(shipment_id,amount,currency,payment_method,payment_status,transaction_id)
  values(v_shipment_id,v_payment.amount,v_currency,v_payment.payment_method,'pending',v_payment.transaction_id)
  returning id into v_payment_id;

  insert into public.receipts(shipment_id,payment_id,receipt_number,amount,currency,payment_method,status,
    sender_details,recipient_details,shipment_details,payment_info,collection_info)
  values(v_shipment_id,v_payment_id,v_receipt.receipt_number,v_payment.amount,v_currency,v_payment.payment_method,'pending',
    v_receipt.sender_details,v_receipt.recipient_details,v_receipt.shipment_details,v_receipt.payment_info,v_receipt.collection_info);

  return v_shipment_id;
end;
$$;

create function public.regional_manual_booking(p_booking jsonb, p_payment jsonb, p_receipt jsonb)
returns uuid language sql security invoker set search_path=''
return private.regional_manual_booking(p_booking,p_payment,p_receipt);
revoke all on function private.regional_manual_booking(jsonb,jsonb,jsonb), public.regional_manual_booking(jsonb,jsonb,jsonb) from public,anon;
grant execute on function private.regional_manual_booking(jsonb,jsonb,jsonb), public.regional_manual_booking(jsonb,jsonb,jsonb) to authenticated;

create function private.regional_edit_run(p_run_id uuid, p_expected_status text, p_route text, p_vehicle text,
  p_start time, p_end time)
returns void language plpgsql security definer set search_path='' as $$
declare v_run public.driver_runs;
begin
  select * into v_run from public.driver_runs where id=p_run_id for update;
  if not found or not private.regional_driver_run_visible(p_run_id) then
    raise exception 'Run unavailable in your region' using errcode='42501';
  end if;
  if v_run.status is distinct from p_expected_status or v_run.status not in ('planned','active') then
    raise exception 'The run changed. Refresh and try again.';
  end if;
  if nullif(trim(p_route),'') is null or p_end<=p_start then raise exception 'Check the route name and times'; end if;
  if v_run.run_type is distinct from 'delivery' and v_run.route_name is distinct from trim(p_route)
    and not exists (select from public.collection_schedules cs where cs.route=trim(p_route)
      and cs.deleted_at is null and cs.approved is distinct from false
      and private.collection_business_region(cs.country)=private.admin_workspace_region()) then
    raise exception 'Route unavailable in your region' using errcode='42501';
  end if;
  update public.driver_runs set route_name=trim(p_route),vehicle_label=p_vehicle,
    scheduled_start=p_start,scheduled_end=p_end,updated_at=now() where id=p_run_id;
end;
$$;

create function public.regional_edit_run(p_run_id uuid, p_expected_status text, p_route text, p_vehicle text,
  p_start time, p_end time)
returns void language sql security invoker set search_path=''
return private.regional_edit_run(p_run_id,p_expected_status,p_route,p_vehicle,p_start,p_end);
revoke all on function private.regional_edit_run(uuid,text,text,text,time,time),
  public.regional_edit_run(uuid,text,text,text,time,time) from public,anon;
grant execute on function private.regional_edit_run(uuid,text,text,text,time,time),
  public.regional_edit_run(uuid,text,text,text,time,time) to authenticated;

create or replace function public.save_shipment_invoice(p_shipment_id uuid, p_invoice jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ship public.shipments%rowtype;
  v_old jsonb;
  v_new jsonb;
  v_total numeric;
  v_paid numeric;
  v_actor uuid := auth.uid();
  v_sync text;
begin
  if not (public.is_operations_admin() or public.is_finance_staff() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then
    raise exception 'Admin or finance access required' using errcode = '42501';
  end if;
  if p_invoice is null or jsonb_typeof(p_invoice) <> 'object' then
    raise exception 'Invoice details are missing' using errcode = '22023';
  end if;

  select * into v_ship from public.shipments where id = p_shipment_id and deleted_at is null for update;
  if not found then
    raise exception 'Shipment not found' using errcode = 'P0002';
  end if;

  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_shipment(p_shipment_id);
    if p_invoice ? 'currency' and p_invoice->>'currency' is distinct from
      (case when private.admin_workspace_region()='Ireland' then 'EUR' else 'GBP' end) then
      raise exception 'Use the collection region currency';
    end if;
    p_invoice := p_invoice - array['payments','invoiceNumber','publishedToCustomerAt','sentAt'];
  end if;

  v_old := coalesce(v_ship.metadata->'invoice', '{}'::jsonb);
  if nullif(btrim(coalesce(v_old->>'invoiceNumber', '')), '') is null then
    raise exception 'Create the invoice before editing it' using errcode = '22023';
  end if;

  -- Who issued, confirmed and verified it, whether it is deleted, and the paid
  -- flag are each set by their own action, never by a form that happened to
  -- carry an old copy of them.
  v_new := v_old || (p_invoice - array[
    'issuedAt', 'issuedBy', 'driverConfirmedAt', 'driverConfirmedBy', 'verifiedAt', 'verifiedBy',
    'verificationNote', 'deletedAt', 'paid', 'paymentStatusSetAt', 'paymentStatusSetBy']);

  if nullif(btrim(coalesce(v_new->>'invoiceNumber', '')), '') is null then
    v_new := v_new || jsonb_build_object('invoiceNumber', v_old->>'invoiceNumber');
  end if;
  if coalesce(jsonb_array_length(case when jsonb_typeof(v_new->'items') = 'array' then v_new->'items' end), 0) = 0 then
    raise exception 'An invoice needs at least one line' using errcode = '22023';
  end if;

  v_new := v_new || jsonb_build_object('payments', public.invoice_payments_with_ids(v_new));
  v_total := public.invoice_total(v_new);
  v_paid := public.invoice_paid_amount(v_new);
  v_new := v_new || jsonb_build_object('paid',
    (v_total > 0 and v_paid >= v_total - 0.005)
    -- An old invoice marked paid before payments were itemised stays paid.
    or (v_paid = 0 and coalesce(v_old->>'paid', '') = 'true'));

  update public.shipments
     set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{invoice}', v_new, true),
         updated_at = now()
   where id = p_shipment_id;

  v_sync := public.sync_driver_invoice_from_shipment(p_shipment_id, v_new);

  insert into public.shipment_events(shipment_id, event_type, actor_id, details)
  values (p_shipment_id, 'invoice_edited', v_actor, jsonb_strip_nulls(jsonb_build_object(
    'invoiceNumber', v_new->>'invoiceNumber', 'total', v_total, 'paid', v_paid, 'driverInvoiceSync', v_sync)));

  return v_new;
end $$;

create function private.regional_customer_list()
returns jsonb language sql stable security definer set search_path='' as $$
  with scoped as (
    select s.*, coalesce(s.metadata->'sender',s.metadata->'senderDetails',s.metadata->'sender_details','{}') sender,
      coalesce(s.customer_id::text,s.user_id::text,
        nullif(lower(s.metadata->'sender'->>'email'),''),
        nullif(s.metadata->'sender'->>'phone',''),s.id::text) customer_key
    from public.shipments s
    where s.deleted_at is null and private.regional_shipment_visible(s.id)
  ), customers as (
    select *,
      count(*) over (partition by customer_key) shipment_count,
      sum(case when nullif(metadata->'invoice'->>'invoiceNumber','') is not null
        and metadata->'invoice'->>'deletedAt' is null then public.invoice_total(metadata->'invoice') else 0 end)
        over (partition by customer_key) lifetime_value,
      sum(case when nullif(metadata->'invoice'->>'invoiceNumber','') is not null
        and metadata->'invoice'->>'deletedAt' is null then greatest(0,public.invoice_total(metadata->'invoice') -
          public.invoice_paid_amount(metadata->'invoice')) else 0 end)
        over (partition by customer_key) outstanding
    from scoped
  ), latest as (
    select distinct on (customer_key) * from customers order by customer_key,created_at desc,id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key',customer_key,'customerId',customer_id,'profileId',user_id,
    'fullName',coalesce(nullif(sender->>'name',''),nullif(trim(concat_ws(' ',sender->>'firstName',sender->>'lastName')),''),'Unknown customer'),
    'email',sender->>'email','phone',sender->>'phone','country',private.admin_workspace_region(),
    'customerReference',customer_reference,'pickupAddress',sender->>'address',
    'shipmentCount',shipment_count,'quoteCount',0,'lifetimeValue',lifetime_value,'outstanding',outstanding,
    'currency',case when private.admin_workspace_region()='Ireland' then 'EUR' else 'GBP' end,
    'lastBooking',created_at,'lastActivity',created_at,'active',true
  ) order by created_at desc),'[]')
  from latest;
$$;

create function public.regional_customer_list()
returns jsonb language sql stable security invoker set search_path=''
return private.regional_customer_list();
revoke all on function private.regional_customer_list(), public.regional_customer_list() from public,anon;
grant execute on function private.regional_customer_list(), public.regional_customer_list() to authenticated;

create function private.regional_plan_collection_group(p_group_id uuid, p_driver_id uuid, p_date date,
  p_route text, p_shipment_ids uuid[], p_run_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  perform 1 from public.collection_runs where id=p_group_id for update;
  if not private.regional_group_visible(p_group_id) or exists (
    select from public.shipments s where s.id=any(p_shipment_ids)
      and s.collection_run_id is distinct from p_group_id
  ) then raise exception 'Collection group unavailable in your region' using errcode='42501'; end if;
  if not exists (select from public.collection_runs r where r.id=p_group_id
    and r.route=trim(p_route) and r.collection_date=p_date) then
    raise exception 'Use the collection group’s route and date';
  end if;
  v_id := public.admin_plan_collection_run(p_driver_id,p_date,p_route,p_shipment_ids,p_run_id);
  update public.collection_runs set driver_run_id=v_id,status='active' where id=p_group_id;
  return v_id;
end;
$$;

create function public.regional_plan_collection_group(p_group_id uuid, p_driver_id uuid, p_date date,
  p_route text, p_shipment_ids uuid[], p_run_id uuid)
returns uuid language sql security invoker set search_path=''
return private.regional_plan_collection_group(p_group_id,p_driver_id,p_date,p_route,p_shipment_ids,p_run_id);
revoke all on function private.regional_plan_collection_group(uuid,uuid,date,text,uuid[],uuid),
  public.regional_plan_collection_group(uuid,uuid,date,text,uuid[],uuid) from public,anon;
grant execute on function private.regional_plan_collection_group(uuid,uuid,date,text,uuid[],uuid),
  public.regional_plan_collection_group(uuid,uuid,date,text,uuid[],uuid) to authenticated;

create function private.regional_respond_to_itemized_quote(p_quote_id uuid,p_items jsonb,
  p_valid_until date,p_notes text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_region text:=private.admin_workspace_region(); v_total numeric;
begin
  if not coalesce(v_region in ('UK','Ireland'),false) then
    raise exception 'Regional access required' using errcode='42501';
  end if;
  perform private.assert_regional_quote(p_quote_id);
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Item prices are required'; end if;
  select sum((item->>'amount')::numeric) into v_total from jsonb_array_elements(p_items) item;
  if v_total is null or v_total<=0 or exists (
    select from jsonb_array_elements(p_items) item where coalesce((item->>'amount')::numeric,0)<=0
  ) then raise exception 'Enter a positive price for each item'; end if;
  update public.custom_quotes set quote_items=p_items where id=p_quote_id;
  return public.respond_custom_quote(p_quote_id,'approve',v_total,
    case when v_region='Ireland' then 'EUR' else 'GBP' end,p_valid_until,p_notes);
end;
$$;

create function public.regional_respond_to_itemized_quote(p_quote_id uuid,p_items jsonb,
  p_valid_until date,p_notes text)
returns jsonb language sql security invoker set search_path=''
return private.regional_respond_to_itemized_quote(p_quote_id,p_items,p_valid_until,p_notes);
revoke all on function private.regional_respond_to_itemized_quote(uuid,jsonb,date,text),
  public.regional_respond_to_itemized_quote(uuid,jsonb,date,text) from public,anon;
grant execute on function private.regional_respond_to_itemized_quote(uuid,jsonb,date,text),
  public.regional_respond_to_itemized_quote(uuid,jsonb,date,text) to authenticated;

create or replace function public.set_shipment_address_verification(
  p_shipment_id uuid,
  p_which text,
  p_verified boolean default true,
  p_latitude double precision default null,
  p_longitude double precision default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_which text := lower(coalesce(p_which, 'pickup'));
  v_has_point boolean := p_latitude is not null and p_longitude is not null;
  v_row public.shipments%rowtype;
begin
  if not (public.is_operations_admin() or public.is_finance_staff() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then
    raise exception 'Only admin or finance can verify an address'
      using errcode = '42501';
  end if;

  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_shipment(p_shipment_id);
  end if;

  if v_which not in ('pickup', 'delivery') then
    raise exception 'p_which must be pickup or delivery, got %', p_which
      using errcode = '22023';
  end if;

  -- Guard the point before it is written: a swapped lat/lng, or a zero pair
  -- from an empty form, would put a driver in the Atlantic.
  if v_has_point and (p_latitude < -90 or p_latitude > 90 or p_longitude < -180 or p_longitude > 180) then
    raise exception 'Coordinates out of range: %, %', p_latitude, p_longitude
      using errcode = '22023';
  end if;
  if v_has_point and p_latitude = 0 and p_longitude = 0 then
    raise exception 'Refusing to save a null island coordinate'
      using errcode = '22023';
  end if;

  if v_which = 'pickup' then
    update public.shipments set
      pickup_address_verified = coalesce(p_verified, true),
      pickup_address_verified_at = case when coalesce(p_verified, true) then now() else null end,
      pickup_address_verified_by = case when coalesce(p_verified, true) then auth.uid() else null end,
      pickup_latitude = case when v_has_point then p_latitude else pickup_latitude end,
      pickup_longitude = case when v_has_point then p_longitude else pickup_longitude end,
      pickup_geocode_precision = case when v_has_point then 'manual' else pickup_geocode_precision end,
      updated_at = now()
    where id = p_shipment_id
    returning * into v_row;
  else
    update public.shipments set
      delivery_address_verified = coalesce(p_verified, true),
      delivery_address_verified_at = case when coalesce(p_verified, true) then now() else null end,
      delivery_address_verified_by = case when coalesce(p_verified, true) then auth.uid() else null end,
      delivery_latitude = case when v_has_point then p_latitude else delivery_latitude end,
      delivery_longitude = case when v_has_point then p_longitude else delivery_longitude end,
      delivery_geocode_precision = case when v_has_point then 'manual' else delivery_geocode_precision end,
      updated_at = now()
    where id = p_shipment_id
    returning * into v_row;
  end if;

  if v_row.id is null then
    raise exception 'Shipment % not found', p_shipment_id using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'which', v_which,
    'verified', case when v_which = 'pickup' then v_row.pickup_address_verified else v_row.delivery_address_verified end,
    'latitude', case when v_which = 'pickup' then v_row.pickup_latitude else v_row.delivery_latitude end,
    'longitude', case when v_which = 'pickup' then v_row.pickup_longitude else v_row.delivery_longitude end,
    'precision', case when v_which = 'pickup' then v_row.pickup_geocode_precision else v_row.delivery_geocode_precision end
  );
end $$;

create or replace function public.create_shipment_delivery_note(
  p_shipment_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ship public.shipments%rowtype;
  v_note public.delivery_note_records%rowtype;
  v_reference text;
  v_invoice_number text;
  v_actor uuid := auth.uid();
  v_recipient jsonb;
  v_sender jsonb;
  v_invoice jsonb;
  v_total numeric;
  v_paid numeric;
  v_suffix integer := 0;
begin
  if not (public.is_operations_admin() or public.is_finance_staff() or public.is_staff_member() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)) then
    raise exception 'Staff access required' using errcode = '42501';
  end if;

  if coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) then
    perform private.assert_regional_shipment(p_shipment_id);
  end if;

  select * into v_ship from public.shipments where id = p_shipment_id for update;
  if not found then
    raise exception 'Shipment % not found', p_shipment_id using errcode = 'P0002';
  end if;

  -- One note per shipment. Pressing the button twice returns the first one
  -- rather than issuing a second note for the same goods.
  select * into v_note from public.delivery_note_records
   where shipment_id = p_shipment_id and voided_at is null
   order by created_at limit 1;
  if found then
    return jsonb_build_object('noteId', v_note.id, 'reference', v_note.reference, 'created', false);
  end if;

  if v_ship.collected_at is null
     and lower(coalesce(v_ship.status, '')) not in
         ('collected', 'at warehouse', 'enroute to zimbabwe', 'in transit',
          'zim warehouse', 'out for delivery', 'delivered') then
    raise exception 'Collect the goods before raising the delivery note' using errcode = '22023';
  end if;

  v_invoice := coalesce(v_ship.metadata->'invoice', '{}'::jsonb);
  v_invoice_number := nullif(trim(coalesce(v_invoice->>'invoiceNumber', '')), '');
  if v_invoice_number is null then
    raise exception 'Create the invoice before the delivery note' using errcode = '22023';
  end if;

  v_sender := coalesce(v_ship.metadata->'sender', v_ship.metadata->'senderDetails', '{}'::jsonb);
  v_recipient := coalesce(v_ship.metadata->'recipient', v_ship.metadata->'receiverDetails', '{}'::jsonb);

  select
    coalesce(sum(coalesce((i->>'quantity')::numeric, 0) * coalesce((i->>'unitPrice')::numeric, 0)), 0)
    - coalesce((v_invoice->>'discount')::numeric, 0)
  into v_total
  from jsonb_array_elements(
    case when jsonb_typeof(v_invoice->'items') = 'array' then v_invoice->'items' else '[]'::jsonb end) i;

  select coalesce(sum(coalesce((pay->>'amount')::numeric, 0)), 0) into v_paid
  from jsonb_array_elements(
    case when jsonb_typeof(v_invoice->'payments') = 'array' then v_invoice->'payments' else '[]'::jsonb end) pay;

  -- REF as printed: first three letters of the shipper's given name, then the
  -- invoice number. `reference` is unique on upper(reference), so a second note
  -- against the same invoice takes the next load suffix rather than failing.
  v_reference := upper(left(regexp_replace(coalesce(
    nullif(trim(v_sender->>'firstName'), ''),
    split_part(trim(coalesce(v_sender->>'name', 'ZIM')), ' ', 1)), '[^A-Za-z]', '', 'g') || 'XXX', 3))
    || v_invoice_number;
  while exists (select 1 from public.delivery_note_records
                 where upper(reference) = upper(v_reference)) loop
    v_suffix := v_suffix + 1;
    if v_suffix > 25 then
      raise exception 'Too many delivery notes already issued against %', v_invoice_number;
    end if;
    v_reference := upper(left(regexp_replace(coalesce(
      nullif(trim(v_sender->>'firstName'), ''),
      split_part(trim(coalesce(v_sender->>'name', 'ZIM')), ' ', 1)), '[^A-Za-z]', '', 'g') || 'XXX', 3))
      || v_invoice_number || chr(64 + v_suffix);
  end loop;

  insert into public.delivery_note_records (
    reference, invoice_number, load_suffix,
    shipper_name, shipper_phone, shipper_address,
    recipient_name, recipient_phone, recipient_address, recipient_city,
    items, delivery_mode, paid, balance_due, note_date,
    shipment_id, confirmed_by
  ) values (
    v_reference,
    v_invoice_number,
    case when v_suffix > 0 then chr(64 + v_suffix) else null end,
    nullif(trim(coalesce(v_sender->>'name',
      concat_ws(' ', v_sender->>'firstName', v_sender->>'lastName'))), ''),
    nullif(trim(coalesce(v_sender->>'phone', '')), ''),
    nullif(trim(concat_ws(', ', nullif(v_sender->>'address', ''),
      nullif(v_sender->>'city', ''), nullif(v_sender->>'postalCode', ''))), ''),
    nullif(trim(coalesce(v_recipient->>'name', '')), ''),
    nullif(trim(coalesce(v_recipient->>'phone', '')), ''),
    nullif(trim(coalesce(v_recipient->>'address', '')), ''),
    nullif(trim(coalesce(v_recipient->>'city', '')), ''),
    coalesce(case when jsonb_typeof(v_invoice->'items') = 'array' then v_invoice->'items' end, '[]'::jsonb),
    case when coalesce(v_ship.metadata->'collection'->>'selfCollection', 'false') = 'true'
         then 'self_collection' else 'door_to_door' end,
    v_paid >= v_total - 0.005 and v_total > 0,
    greatest(0, v_total - v_paid),
    current_date,
    p_shipment_id,
    v_actor
  ) returning * into v_note;

  insert into public.shipment_events(shipment_id, event_type, actor_id, details)
  values (p_shipment_id, 'delivery_note_created', v_actor,
          jsonb_build_object('reference', v_reference, 'invoiceNumber', v_invoice_number));

  return jsonb_build_object('noteId', v_note.id, 'reference', v_note.reference, 'created', true);
end $$;

create function private.regional_cancel_run(p_run_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_status text; v_stop_id uuid;
begin
  select status into v_status from public.driver_runs where id=p_run_id for update;
  if not found or not private.regional_driver_run_visible(p_run_id) then
    raise exception 'Run unavailable in your region' using errcode='42501';
  end if;
  if v_status='cancelled' then return; end if;
  if v_status='completed' then raise exception 'This run is already completed'; end if;

  for v_stop_id in select id from public.driver_run_stops
    where run_id=p_run_id and status not in ('completed','failed') order by stop_order for update
  loop
    perform public.remove_run_stop(v_stop_id);
  end loop;
  update public.driver_runs set status='cancelled',updated_at=now() where id=p_run_id;
end;
$$;

create function public.regional_cancel_run(p_run_id uuid)
returns void language sql security invoker set search_path=''
return private.regional_cancel_run(p_run_id);
revoke all on function private.regional_cancel_run(uuid),public.regional_cancel_run(uuid) from public,anon;
grant execute on function private.regional_cancel_run(uuid),public.regional_cancel_run(uuid) to authenticated;

-- The original screens also load data through these existing RPCs.
create or replace function public.admin_missed_collections() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_operations_admin() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false),false) then raise exception 'Operations access required'; end if;
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v_result from (
    select distinct on (s.id) s.id as shipment_id,st.id as stop_id,s.customer_reference,s.tracking_number,
      s.metadata->'sender' as sender,r.route_name,r.run_date,st.failure_reason,st.failure_note,st.status
    from public.driver_run_stops st join public.driver_runs r on r.id=st.run_id join public.shipments s on s.id=st.shipment_id
    where st.stop_type='collection' and st.status<>'completed' and (st.status='failed' or r.run_date<current_date)
      and (not (select private.is_regional_staff_account()) or private.regional_shipment_visible(s.id))
      and s.deleted_at is null and lower(coalesce(s.collection_status,''))<>'collected'
      and lower(coalesce(s.status,'')) not in ('cancelled','delivered','in transit','enroute to zimbabwe','at warehouse','zim warehouse')
      and not exists(select 1 from public.driver_run_stops newer join public.driver_runs nr on nr.id=newer.run_id
        where newer.shipment_id=s.id and newer.id<>st.id and newer.status<>'failed' and nr.status<>'cancelled' and nr.run_date>=current_date)
      and coalesce(public.parse_schedule_date(s.metadata->'collection'->>'date'),r.run_date)<=greatest(current_date,r.run_date)
    order by s.id,r.run_date desc,st.created_at desc
  ) x;
  -- An alert belongs to real operations users, rather than an unreadable zero UUID.
  insert into public.notifications(user_id,title,message,type,related_id,is_read)
  select p.id,'Collection needs rescheduling',coalesce(x->>'customer_reference',x->>'tracking_number')||' was not collected on '||(x->>'run_date')||'. Choose another collection date.',
    'missed_collection',(x->>'stop_id')::uuid,false
  from jsonb_array_elements(v_result) x cross join public.profiles p
  where ((coalesce(private.admin_workspace_region() in ('UK','Ireland'),false) and p.id=auth.uid())
    or (not (select private.is_regional_staff_account()) and (p.is_admin or lower(coalesce(p.role,'')) in ('admin','logistics'))))
    and not exists(select 1 from public.notifications n where n.user_id=p.id and n.type='missed_collection' and n.related_id=(x->>'stop_id')::uuid);
  return v_result;
end $$;

create or replace function public.period_delivery_notes(p_period_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when not (public.is_operations_admin() or public.is_finance_staff() or public.is_staff_member() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false))
    then jsonb_build_object('error', 'Staff access required')
    else coalesce((
      select jsonb_agg(jsonb_build_object(
        'noteId', n.id,
        'reference', n.reference,
        'invoiceNumber', n.invoice_number,
        'noteDate', n.note_date,
        'paid', n.paid,
        'balanceDue', n.balance_due,
        'deliveryMode', n.delivery_mode,
        'voidedAt', n.voided_at,
        'recipientName', n.recipient_name,
        'recipientCity', n.recipient_city,
        'items', n.items,
        'createdAt', n.created_at,
        'shipmentId', s.id,
        'trackingNumber', s.tracking_number,
        'customerReference', s.customer_reference,
        'shipmentStatus', s.status,
        'currency', coalesce(s.metadata->'invoice'->>'currency', 'GBP'),
        'route', coalesce(cs.route, s.metadata->'collection'->>'route'),
        'customerName', coalesce(
          n.shipper_name,
          s.metadata->'sender'->>'name',
          trim(concat_ws(' ',
            s.metadata->'sender'->>'firstName',
            s.metadata->'sender'->>'lastName')))
      ) order by n.created_at desc)
      from public.delivery_note_records n
      join public.shipments s on s.id = n.shipment_id
      left join public.collection_schedules cs on cs.id = s.collection_schedule_id
      where s.collection_period_id = p_period_id
        and s.deleted_at is null
        and (not (select private.is_regional_staff_account()) or private.regional_shipment_visible(s.id))
    ), '[]'::jsonb)
  end;
$$;

create or replace function public.customer_statement(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_rows jsonb;
  v_allowed boolean;
begin
  select public.is_operations_admin() or public.is_finance_staff() or coalesce(private.admin_workspace_region() in ('UK','Ireland'),false)
         or exists (select 1 from public.customers c
                     where c.id = p_customer_id and c.profile_id = auth.uid())
    into v_allowed;
  if not v_allowed then
    raise exception 'Not your statement' using errcode = '42501';
  end if;

  with charges as (
    select l.shipment_id,
           l.created_at as at,
           l.invoice_number as ref,
           'charge' as kind,
           l.invoiced as amount,
           l.currency,
           null::text as method,
           null::text as payment_id,
           null::text as note
      from public.issued_invoice_lines l
     where l.customer_id = p_customer_id
       and (not (select private.is_regional_staff_account()) or private.regional_shipment_visible(l.shipment_id))
  ),
  credits as (
    select l.shipment_id,
           coalesce((p->>'date')::timestamptz, l.created_at) as at,
           l.invoice_number as ref,
           'payment' as kind,
           -coalesce((p->>'amount')::numeric, 0) as amount,
           l.currency,
           p->>'method' as method,
           -- Entries written before payments carried ids have none; the line is
           -- still shown, it simply cannot be edited until it is re-recorded.
           p->>'id' as payment_id,
           coalesce(p->>'reference', p->>'note') as note
      from public.issued_invoice_lines l
      join public.shipments s on s.id = l.shipment_id
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(s.metadata->'invoice'->'payments') = 'array'
             then s.metadata->'invoice'->'payments' else '[]'::jsonb end) p
     where l.customer_id = p_customer_id
       and (not (select private.is_regional_staff_account()) or private.regional_shipment_visible(l.shipment_id))
  ),
  ordered as (
    -- Order by the calendar day, then charge before payment.
    --
    -- Not by timestamp: a payment carries a plain date, which is midnight,
    -- while the invoice it settles carries the booking's real time of day. Any
    -- payment therefore sorts ahead of the invoice it pays, and the statement
    -- opens hundreds in credit before the first bill is raised.
    --
    -- The running balance is per currency: a euro payment does not reduce a
    -- sterling debt, and one blended balance reconciles against neither.
    select *, sum(amount) over (partition by currency
                                order by at::date, kind, at
                                rows between unbounded preceding and current row) as balance
      from (select * from charges union all select * from credits) both_sides
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'shipmentId', shipment_id, 'at', at, 'reference', ref, 'kind', kind,
           'amount', amount, 'currency', currency, 'method', method,
           'paymentId', payment_id, 'note', note, 'balance', balance
         ) order by at::date, kind, at), '[]'::jsonb)
    into v_rows from ordered;

  return v_rows;
end $function$;

create function private.regional_driver_on_date(p_driver_id uuid,p_date date)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.driver_runs r
    where r.driver_id=p_driver_id and r.run_date=p_date
      and r.status is distinct from 'cancelled' and private.regional_driver_run_visible(r.id)
  );
$$;
revoke all on function private.regional_driver_on_date(uuid,date) from public,anon;
grant execute on function private.regional_driver_on_date(uuid,date) to authenticated;

do $$
declare v_table text; v_scope text;
begin
  for v_table,v_scope in select * from (values
    ('driver_attendance', 'private.regional_driver_on_date(driver_id,work_date)'),
    ('driver_live_locations', 'private.regional_driver_on_date(driver_id,current_date)'),
    ('driver_presence', 'private.regional_driver_on_date(driver_id,current_date)')
  ) as scope(table_name,predicate)
  loop
    execute format('create policy "Regional staff read scoped telemetry" on public.%I for select to authenticated using (%s)',v_table,v_scope);
    execute format('create policy "Regional staff read only scoped telemetry" on public.%I as restrictive for select to authenticated using (not (select private.is_regional_staff_account()) or (%s))',v_table,v_scope);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
