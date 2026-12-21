begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

create table private.staff_write_mode (
  singleton boolean primary key default true check (singleton),
  read_only boolean not null default false
);
alter table private.staff_write_mode enable row level security;
insert into private.staff_write_mode default values;
revoke all on private.staff_write_mode from public, anon, authenticated;

-- Use the verified, existing owner account and its protected membership.
create function private.staff_write_mode_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.company_is_super_admin() and exists (
    select 1 from auth.users
    where id = auth.uid() and lower(email) = 'voyagetechsolutions@gmail.com'
      and email_confirmed_at is not null
  );
$$;

create function private.staff_writes_blocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and exists (select 1 from private.staff_write_mode where read_only)
    and not private.staff_write_mode_owner()
    and (
      exists (
        select 1 from public.profiles
        where id = auth.uid() and (is_admin or lower(coalesce(role, 'customer')) <> 'customer')
      )
      or exists (select 1 from private.regional_admin_accounts where user_id = auth.uid())
    );
$$;

create function public.staff_writes_blocked() returns boolean
language sql stable set search_path = '' as $$ select private.staff_writes_blocked(); $$;

create function private.block_staff_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.staff_writes_blocked() then
    raise exception 'Staff read-only mode is active. Changes are paused.' using errcode = '42501';
  end if;
  return null; -- Statement-level trigger
end;
$$;

-- Statement-level enforcement also covers SECURITY DEFINER RPCs that retain
-- the caller's JWT. Keep audit writes available for protected reads and exports.
do $$
declare relation record;
begin
  for relation in
    select n.nspname, c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')
      and c.relname <> 'company_audit_events'
      and not exists (
        select 1 from pg_depend d
        where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e'
      )
    order by n.nspname, c.relname
  loop
    execute format('create trigger staff_read_only before insert or update or delete or truncate on %I.%I for each statement execute function private.block_staff_write()', relation.nspname, relation.relname);
  end loop;
end;
$$;

-- Storage is served outside the Data API. Apply only to mutations.
create policy staff_read_only_insert on storage.objects as restrictive
  for insert to authenticated with check (not (select private.staff_writes_blocked()));
create policy staff_read_only_update on storage.objects as restrictive
  for update to authenticated using (not (select private.staff_writes_blocked()))
  with check (not (select private.staff_writes_blocked()));
create policy staff_read_only_delete on storage.objects as restrictive
  for delete to authenticated using (not (select private.staff_writes_blocked()));

create function private.set_staff_read_only(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.staff_write_mode_owner() then
    raise exception 'Verified owner access required' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'Read-only status is required' using errcode = '22004';
  end if;

  update private.staff_write_mode set read_only = p_enabled where read_only <> p_enabled;
  if found then
    insert into public.company_audit_events
      (actor_id, actor_name, actor_role, actor_kind, action, entity_type, changed_fields, before_data, after_data)
    select p.id, p.full_name, p.role, 'authenticated_user',
      'SET_STAFF_READ_ONLY', 'staff_write_mode', array['read_only'],
      jsonb_build_object('read_only', not p_enabled), jsonb_build_object('read_only', p_enabled)
    from public.profiles p where p.id = auth.uid();
  end if;
  return p_enabled;
end;
$$;

create function public.set_staff_read_only(p_enabled boolean) returns boolean
language sql set search_path = '' as $$ select private.set_staff_read_only(p_enabled); $$;

create function private.system_admin_attention(p_payment_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.company_is_super_admin() then
    raise exception 'Super admin access required' using errcode = '42501';
  end if;

  with failures as (
    select distinct on (a.stop_id) a.stop_id, a.reported_at, s.tracking_number
    from public.collection_sync_attempts a
    join public.driver_run_stops stop on stop.id = a.stop_id
    left join public.shipments s on s.id = stop.shipment_id
    where a.state in ('failed', 'conflict') and a.resolved_review_id is null
      and not exists (
        select 1 from public.collection_submission_receipts r
        where r.actor_id = a.actor_id and r.submission_key = a.submission_key
      )
    order by a.stop_id, a.reported_at desc, a.submission_key
  ), payments as (
    select p.id, p.amount, coalesce(p.currency, 'GBP') as currency, p.created_at,
      p.payment_method, p.transaction_id, s.tracking_number
    from public.payments p
    left join public.shipments s on s.id = p.shipment_id
    where p.reconciled_at is null
      and lower(coalesce(p.payment_status, '')) in ('completed', 'paid', 'success', 'succeeded')
  )
  select jsonb_build_object(
    'readOnly', (select read_only from private.staff_write_mode),
    'canManage', private.staff_write_mode_owner(),
    'collectionCount', (select count(*) from failures),
    'paymentCount', (select count(*) from payments),
    'collections', coalesce((
      select jsonb_agg(to_jsonb(f) order by reported_at, stop_id)
      from (select * from failures order by reported_at, stop_id limit 5) f
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(to_jsonb(p) order by created_at, id)
      from (select * from payments order by created_at, id limit 5 offset greatest(p_payment_offset, 0)) p
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create function public.system_admin_attention(p_payment_offset integer default 0) returns jsonb
language sql stable set search_path = '' as $$ select private.system_admin_attention(p_payment_offset); $$;

revoke all on function private.staff_write_mode_owner(), private.block_staff_write(),
  private.staff_writes_blocked(), public.staff_writes_blocked(),
  private.set_staff_read_only(boolean), public.set_staff_read_only(boolean),
  private.system_admin_attention(integer), public.system_admin_attention(integer) from public, anon, authenticated;
grant usage on schema private to anon, authenticated, service_role;
grant execute on function private.staff_writes_blocked() to anon, authenticated, service_role;
grant execute on function public.staff_writes_blocked() to anon, authenticated;
grant execute on function private.set_staff_read_only(boolean), public.set_staff_read_only(boolean),
  private.system_admin_attention(integer), public.system_admin_attention(integer) to authenticated;

notify pgrst, 'reload schema';
commit;
