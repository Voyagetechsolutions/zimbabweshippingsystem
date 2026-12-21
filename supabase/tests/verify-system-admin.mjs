import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const owner = '10000000-0000-4000-8000-000000000001';
const admin = '10000000-0000-4000-8000-000000000002';
const customer = '10000000-0000-4000-8000-000000000003';
const regional = '10000000-0000-4000-8000-000000000004';
const driver = '10000000-0000-4000-8000-000000000005';
const shipment = '20000000-0000-4000-8000-000000000001';
const stop = '30000000-0000-4000-8000-000000000001';
const otherStop = '30000000-0000-4000-8000-000000000002';
const query = async (sql, args = []) => (await db.query(sql, args)).rows;
const call = async (sql) => (await query(`select ${sql} as result`))[0].result;
const signIn = (id) => query("select set_config('test.uid', $1, false)", [id]);

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema private;
    create schema storage;
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('test.uid', true), '')::uuid$$;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create table public.profiles (id uuid primary key, role text, is_admin boolean, full_name text);
    create table private.regional_admin_accounts (user_id uuid primary key);
    create function private.company_is_super_admin() returns boolean language sql stable as
      $$select auth.uid() = '${owner}'::uuid$$;
    create table public.company_audit_events (
      actor_id uuid, actor_name text, actor_role text, actor_kind text, action text,
      entity_type text, changed_fields text[], before_data jsonb, after_data jsonb
    );
    create table public.shipments (id uuid primary key, tracking_number text);
    create table public.driver_run_stops (id uuid primary key, shipment_id uuid);
    create table public.payments (
      id uuid primary key default gen_random_uuid(), amount numeric, currency text, created_at timestamptz,
      shipment_id uuid, reconciled_at timestamptz, payment_status text, payment_method text, transaction_id text
    );
    create table public.collection_sync_attempts (
      actor_id uuid, stop_id uuid, submission_key text, state text, resolved_review_id uuid, reported_at timestamptz
    );
    create table public.collection_submission_receipts (actor_id uuid, submission_key text);
    create table storage.objects (id int primary key);
    alter table storage.objects enable row level security;
    create policy allowed on storage.objects for all to authenticated using (true) with check (true);
    create function public.staff_rpc_write() returns void language sql security definer as
      $$update public.shipments set tracking_number = 'Updated'$$;
    grant select, update on public.shipments to authenticated;
    grant usage on schema storage to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    insert into auth.users values ('${owner}', 'voyagetechsolutions@gmail.com', now());
    insert into public.profiles values
      ('${owner}','admin',true,'Owner'), ('${admin}','admin',true,'Admin'),
      ('${customer}','customer',false,'Customer'), ('${regional}','customer',false,'Regional'),
      ('${driver}','driver',false,'Driver');
    insert into private.regional_admin_accounts values ('${regional}');
    insert into public.shipments values ('${shipment}','ZS-100');
    insert into public.driver_run_stops values ('${stop}','${shipment}'), ('${otherStop}','${shipment}');
    insert into public.collection_sync_attempts values
      ('${driver}','${stop}','failed','failed',null,now()-interval '1 day'),
      ('${driver}','${stop}','retry','failed',null,now()),
      ('${driver}','${otherStop}','retried-success','failed',null,now()),
      ('${driver}','${otherStop}','offline','pending',null,now()),
      ('${driver}','${otherStop}','reviewed','failed',gen_random_uuid(),now());
    insert into public.collection_submission_receipts values ('${driver}','retried-success');
    insert into public.payments (amount, currency, created_at, shipment_id, reconciled_at, payment_status)
    select 20, 'GBP', now() - n * interval '1 day', '${shipment}', null, 'completed'
    from generate_series(1,6) n;
    insert into public.payments (amount, currency, created_at, shipment_id, reconciled_at, payment_status) values
      (10, 'GBP', now(), '${shipment}', null, 'pending'),
      (10, 'GBP', now(), '${shipment}', now(), 'completed');
  `);
  await db.exec(await readFile(new URL('../migrations/20261221091636_system_admin_attention_and_staff_read_only.sql', import.meta.url), 'utf8'));

  await db.exec('set role authenticated');
  await signIn(admin);
  assert.equal(await call('public.staff_writes_blocked()'), false);
  await assert.rejects(call('public.set_staff_read_only(true)'), /Verified owner/);
  await assert.rejects(call('public.system_admin_attention()'), /Super admin/);

  await signIn(owner);
  const attention = await call('public.system_admin_attention()');
  assert.equal(attention.readOnly, false);
  assert.equal(attention.canManage, true);
  assert.equal(attention.collectionCount, 1);
  assert.equal(attention.collections[0].stop_id, stop);
  assert.equal(attention.paymentCount, 6);
  assert.equal(attention.payments.length, 5);
  assert.equal((await call('public.system_admin_attention(5)')).payments.length, 1);
  assert.equal(await call('public.set_staff_read_only(true)'), true);
  assert.equal(await call('public.set_staff_read_only(true)'), true);
  assert.equal(await call('public.staff_writes_blocked()'), false);

  for (const staff of [admin, regional, driver]) {
    await signIn(staff);
    assert.equal(await call('public.staff_writes_blocked()'), true);
    assert.equal((await query('select tracking_number from public.shipments'))[0].tracking_number, 'ZS-100');
    await assert.rejects(query("update public.shipments set tracking_number = 'Blocked'"), /read-only mode/);
    await assert.rejects(call('public.staff_rpc_write()'), /read-only mode/);
    await assert.rejects(query('insert into storage.objects values (1)'), /row-level security/);
  }

  await signIn(customer);
  assert.equal(await call('public.staff_writes_blocked()'), false);
  await call('public.staff_rpc_write()');
  await query('insert into storage.objects values (1)');
  await signIn(owner);
  await call('public.staff_rpc_write()');
  assert.equal(await call('public.set_staff_read_only(false)'), false);
  await signIn(admin);
  await call('public.staff_rpc_write()');

  await db.exec('reset role');
  assert.equal((await query("select count(*)::int as total from public.company_audit_events where action = 'SET_STAFF_READ_ONLY'"))[0].total, 2);
  await db.exec('set role anon');
  await signIn('');
  assert.equal(await call('public.staff_writes_blocked()'), false);
  await assert.rejects(call('public.system_admin_attention()'), /permission denied/);
  console.log('System Admin checks passed: queue filtering and pagination, owner authorization, staff read-only, customer access, Storage and audit history.');
} finally {
  await db.close();
}
