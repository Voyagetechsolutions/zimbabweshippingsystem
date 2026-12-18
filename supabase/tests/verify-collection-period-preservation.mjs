process.on('uncaughtException', e => { console.error(e.message, e.where || ''); process.exit(1); });
import fs from 'node:fs';
import assert from 'node:assert/strict';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const q = async (s, p = []) => (await db.query(s, p)).rows;

await db.exec(String.raw`
  create role anon;
  create role authenticated;
  create schema auth;
  create schema private;
  create function auth.uid() returns uuid language sql stable set search_path = public, auth as $$
    select nullif(current_setting('test.uid', true), '')::uuid
  $$;
  create table profiles(id uuid primary key, staff_active boolean default true, is_admin boolean default false, role text default 'driver', region text);
  create function is_operations_admin() returns boolean language sql stable set search_path = public, auth as $$
    select coalesce((select is_admin from profiles where id = auth.uid()), false)
  $$;
  create function is_finance_staff() returns boolean language sql stable set search_path = public, auth as $$
    select false
  $$;
  create function private.admin_workspace_region() returns text language sql stable set search_path = public, auth as $$
    select region from profiles where id = auth.uid()
  $$;
  create table app_configuration(key text primary key, value jsonb, active boolean);
  create table collection_periods(id uuid primary key default gen_random_uuid(), name text, month text, year integer, deleted_at timestamptz, created_at timestamptz default now());
  create table collection_schedules(id uuid primary key default gen_random_uuid(), route text, country text, areas text[], pickup_on date, collection_period_id uuid, approved boolean default true, deleted_at timestamptz);
  create table route_collection_dates(id uuid primary key default gen_random_uuid(), schedule_id uuid, collection_period_id uuid, pickup_on date, published boolean default true, deleted_at timestamptz, created_at timestamptz default now());
  create table driver_runs(id uuid primary key default gen_random_uuid(), driver_id uuid, status text default 'planned', run_date date default current_date, run_type text default 'pickup', route_name text, updated_at timestamptz default now());
  create table collection_runs(id uuid primary key default gen_random_uuid(), schedule_id uuid, route text, country text, collection_date date, driver_run_id uuid, status text default 'planned', deleted_at timestamptz, unique(schedule_id, collection_date));
  create table shipments(
    id uuid primary key default gen_random_uuid(), user_id uuid, status text default 'Booking Confirmed',
    origin text, destination text, goods_description text, can_modify boolean default true,
    collection_schedule_id uuid, collection_period_id uuid, collection_run_id uuid, assigned_driver_id uuid,
    driver_status text, collection_status text default 'Awaiting Collection',
    seals_requested integer default 0, pickup_latitude float8, pickup_longitude float8,
    metadata jsonb default '{}', created_at timestamptz default now(), updated_at timestamptz, deleted_at timestamptz
  );
  create table driver_run_stops(id uuid primary key default gen_random_uuid(), run_id uuid references driver_runs(id), shipment_id uuid references shipments(id), stop_type text default 'collection', stop_order integer, status text default 'planned', updated_at timestamptz default now(), created_at timestamptz default now(), failure_reason text, failure_note text);
  create table collection_completion_receipts(id uuid primary key, stop_id uuid unique, shipment_id uuid);
  create table driver_invoices(id uuid primary key default gen_random_uuid(), shipment_id uuid, line_items jsonb, subtotal numeric, total numeric, tax numeric, status text, due_date date, voided_at timestamptz, updated_at timestamptz);
  create table shipment_events(id uuid primary key default gen_random_uuid(), shipment_id uuid, event_type text, actor_id uuid, details jsonb, created_at timestamptz default now());

  create function private.collection_business_region(t text) returns text language sql immutable as $$
    select case when t ilike '%ireland%' or t = 'IE' then 'Ireland' when t in ('UK', 'United Kingdom', 'England', 'Wales', 'Scotland') then 'UK' end
  $$;
  create function private.shipment_workspace_region(s shipments) returns text language sql stable as $$ select coalesce(s.metadata->>'region', 'UK') $$;
  create function private.initial_shipment_workspace_region(s shipments) returns text language sql stable as $$ select coalesce(s.metadata->>'region', 'UK') $$;
  create function private.assert_regional_shipment(sid uuid) returns void language plpgsql as $$ begin return; end $$;
  create function canonical_route_name(t text) returns text language sql immutable as $$ select upper(regexp_replace(trim(coalesce(t, '')), '\s+ROUTE$', '', 'i')) $$;
  create function parse_schedule_date(t text) returns date language plpgsql immutable as $$
    begin
      if t is null or btrim(t) = '' then return null; end if;
      return regexp_replace(t, '(\d+)(st|nd|rd|th)', '\1', 'gi')::date;
    exception when others then return null;
    end
  $$;
  create function collection_route_for_address(p_postcode text, p_city text, p_country text) returns text language sql immutable as $$
    select case
      when upper(coalesce(p_postcode, '')) like 'NN%' then 'NORTHAMPTON'
      when upper(coalesce(p_postcode, '')) like 'B%' then 'BIRMINGHAM'
      else null
    end
  $$;
  create function ensure_collection_run(p_route text, p_date date, p_schedule_id uuid default null, p_country text default null) returns uuid language plpgsql set search_path = public as $$
    declare g uuid;
    begin
      select id into g from collection_runs where schedule_id = p_schedule_id and collection_date = p_date;
      if g is null then
        insert into collection_runs(schedule_id, route, country, collection_date) values(p_schedule_id, p_route, p_country, p_date) returning id into g;
      end if;
      return g;
    end
  $$;
  create function save_shipment_invoice(p_shipment_id uuid, p_invoice jsonb) returns jsonb language sql as $$ select p_invoice $$;
  create function reprice_booking_items(p_draft jsonb, p_existing jsonb) returns jsonb language sql as $$ select coalesce(p_existing, '[]'::jsonb) $$;
  create function booking_line_key(p_item jsonb) returns text language sql as $$ select coalesce(p_item->>'description', 'item') $$;
  create function invoice_numeric(t text) returns numeric language sql as $$ select coalesce(nullif(t, '')::numeric, 0) $$;
  create function invoice_paid_amount(j jsonb) returns numeric language sql as $$ select 0::numeric $$;
  create function invoice_total(j jsonb) returns numeric language sql as $$ select 280::numeric $$;
  create function invoice_subtotal(j jsonb) returns numeric language sql as $$ select 280::numeric $$;
  create function collection_payment_terms(a numeric, m text, c text) returns jsonb language sql as $$ select '{"summary":"Due in 14 days"}'::jsonb $$;
  create function normalize_drum_purchases(j jsonb) returns jsonb language sql as $$ select coalesce(j, '{}'::jsonb) $$;
  create function driver_invoice_status(t numeric, p numeric, d date) returns text language sql as $$ select 'pending' $$;

`);
await db.exec(fs.readFileSync('supabase/migrations/20261218102421_preserve_collection_period_on_edits.sql', 'utf8'));
await db.exec(`
  create trigger aa_booking_postcode_route_update before update of metadata, collection_schedule_id on shipments for each row execute function public.enforce_booking_postcode_route();
`);

const id = () => crypto.randomUUID();
const admin = id(), customer = id(), driver = id(), decPeriod = id(), janPeriod = id();
const northSched = id(), birmSched = id(), decDate = id(), janDate = id(), driverRun = id();

await q('insert into profiles(id, is_admin, region) values($1, true, $2), ($3, false, null)', [admin, 'Company', customer]);
await q("insert into collection_periods(id, name, month, year) values($1, 'December 2026', 'December', 2026), ($2, 'January 2027', 'January', 2027)", [decPeriod, janPeriod]);
await q("insert into collection_schedules(id, route, country, pickup_on, collection_period_id) values($1, 'NORTHAMPTON', 'United Kingdom', '2026-12-18', $3), ($2, 'BIRMINGHAM', 'United Kingdom', '2027-01-15', $4)", [northSched, birmSched, decPeriod, janPeriod]);
await q("insert into route_collection_dates(id, schedule_id, collection_period_id, pickup_on, published) values($1, $2, $3, '2026-12-18', true), ($4, $5, $6, '2027-01-15', true)", [decDate, northSched, decPeriod, janDate, birmSched, janPeriod]);
await q("insert into driver_runs(id, driver_id, run_date, route_name) values($1, $2, '2026-12-18', 'NORTHAMPTON')", [driverRun, driver]);

// 1. Ordinary edits (pricing, receiver, sender name) preserve collection_period_id, run, driver, and planned stop
const ship1 = id();
await q('insert into shipments(id, user_id, collection_schedule_id, collection_period_id, assigned_driver_id, metadata) values($1, $2, $3, $4, $5, $6)', [
  ship1, customer, northSched, decPeriod, driver,
  { region: 'UK', sender: { firstName: 'Cathy', lastName: 'Lindsay-White', country: 'United Kingdom', postalCode: 'NN3 2RQ', city: 'Northampton' }, recipient: { name: 'Rudo', phone: '0771' }, collection: { route: 'NORTHAMPTON', date: '2026-12-18' } },
]);
const run1 = (await q('select collection_run_id from shipments where id = $1', [ship1]))[0].collection_run_id;
assert.ok(run1);
await q('insert into driver_run_stops(run_id, shipment_id, stop_order, status) values($1, $2, 1, $3)', [driverRun, ship1, 'planned']);

await q("select set_config('test.uid', $1, false)", [admin]);
await q('select save_staff_shipment_details($1, $2, $3)', [
  ship1,
  { recipient: { name: 'Rudo Mapfumo', phone: '0771' }, pricing: { finalAmount: 320 } },
  { goods_description: '2 drums' },
]);
const afterOrdinary = (await q('select collection_period_id, collection_run_id, assigned_driver_id from shipments where id = $1', [ship1]))[0];
assert.equal(afterOrdinary.collection_period_id, decPeriod);
assert.equal(afterOrdinary.collection_run_id, run1);
assert.equal(afterOrdinary.assigned_driver_id, driver);
assert.equal((await q('select status from driver_run_stops where shipment_id = $1', [ship1]))[0].status, 'planned');

// 2. Legacy shipment with placeholder date ("To be confirmed") keeps collection_period_id on sender/receiver edits
const legacyShip = id();
await q('insert into shipments(id, user_id, collection_period_id, metadata) values($1, $2, $3, $4)', [
  legacyShip, customer, decPeriod,
  { region: 'UK', sender: { firstName: 'Zeb', lastName: 'Mapara', country: 'United Kingdom', postalCode: 'NN3 2RQ' }, recipient: { name: 'Tafadzwa', phone: '0772' }, collection: { route: 'To be assigned', date: 'To be confirmed' } },
]);
await q("select set_config('test.uid', $1, false)", [customer]);
await q('select update_customer_shipment($1, $2)', [
  legacyShip,
  { recipient: { name: 'Tafadzwa Corrected', phone: '0772' }, sender: { firstName: 'Zeb', lastName: 'Mapara', country: 'United Kingdom', postalCode: 'NN3 2RQ' } },
]);
assert.equal((await q('select collection_period_id from shipments where id = $1', [legacyShip]))[0].collection_period_id, decPeriod);

// 3. Unmapped pickup postcode clears schedule/run, flags for confirmation, and preserves collection_period_id
await q("update shipments set metadata = jsonb_set(metadata, '{sender,postalCode}', '\"ZZ1 1AA\"') where id = $1", [legacyShip]);
const afterUnknownPostcode = (await q('select collection_period_id, collection_schedule_id, collection_run_id, metadata from shipments where id = $1', [legacyShip]))[0];
assert.equal(afterUnknownPostcode.collection_period_id, decPeriod);
assert.equal(afterUnknownPostcode.collection_schedule_id, null);
assert.equal(afterUnknownPostcode.collection_run_id, null);
assert.equal(afterUnknownPostcode.metadata.collection.routeConfirmationRequired, true);

// 4. Changing postcode + route + date via save_staff_shipment_details revalidates cleanly to the new schedule & period
await q("select set_config('test.uid', $1, false)", [admin]);
await q('select save_staff_shipment_details($1, $2, $3)', [
  ship1,
  {
    sender: { firstName: 'Cathy', lastName: 'Lindsay-White', country: 'United Kingdom', postalCode: 'B1 1AA', city: 'Birmingham' },
    collection: { route: 'BIRMINGHAM', date: '2027-01-15' },
  },
  {},
]);
const afterRouteMove = (await q('select collection_schedule_id, collection_period_id, collection_run_id from shipments where id = $1', [ship1]))[0];
assert.equal(afterRouteMove.collection_schedule_id, birmSched);
assert.equal(afterRouteMove.collection_period_id, janPeriod);
assert.ok(afterRouteMove.collection_run_id);

console.log('PASS collection period preservation, partial edit safety, unmapped postcode retention, and route/date revalidation');
await db.close();
