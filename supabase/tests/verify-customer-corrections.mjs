// Runs the shipped SQL against an isolated PostgreSQL engine, never live data.
// Set PGLITE_MODULE to the file URL of a PGlite installation to run this.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const owner = '11111111-1111-1111-1111-111111111111';
const other = '22222222-2222-2222-2222-222222222222';
const shipment = '33333333-3333-3333-3333-333333333333';
const stop = '44444444-4444-4444-4444-444444444444';
const dispatch = '2026-10-03T09:00:00Z';
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const uid = async (id) => q("select set_config('test.uid', $1, false)", [id]);
const receiver = (payload) => q('select update_customer_receiver($1, $2::jsonb)', [shipment, JSON.stringify(payload)]);
const accept = (stamp = dispatch) => q('select accept_collection_window($1, $2)', [shipment, stamp]);
let passed = 0;
const test = async (name, run) => { await run(); passed++; console.log('PASS', name); };
await db.exec(`
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table shipments(id uuid primary key, user_id uuid, status text, collection_status text, metadata jsonb, updated_at timestamptz, deleted_at timestamptz);
create table driver_run_stops(id uuid primary key, shipment_id uuid, stop_type text, status text);
create table shipment_events(shipment_id uuid, event_type text, actor_id uuid, details jsonb);
create table collection_slots(shipment_id uuid primary key, requested_start time, requested_end time, requested_at timestamptz,
 dispatch_start time, dispatch_end time, dispatch_set_at timestamptz);
`);
await db.exec(fs.readFileSync('supabase/migrations/20261003143517_customer_receiver_corrections.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261003144140_collection_window_acceptance.sql', 'utf8'));
const metadata = { confirmation: { confirmedAt: dispatch }, recipient: { name: 'Old', phone: '000', address: 'Depot', city: 'Harare' }, collection: { route: 'London', scheduleId: 'schedule' }, invoice: { invoiceNumber: 'INV-1', items: [{ quantity: 1, unitPrice: 250 }] } };
await q('insert into shipments values ($1,$2,$3,$4,$5::jsonb,now(),null)', [shipment, owner, 'In Transit', 'Collected', JSON.stringify(metadata)]);
await uid(owner);
await test('confirmed and collected bookings allow receiver contact correction, preserving route/address/invoice', async () => {
  await receiver({ name: 'New Receiver', phone: '+263771234567' });
  const row = (await q('select metadata from shipments where id=$1', [shipment]))[0].metadata;
  assert.deepEqual(row, { ...metadata, recipient: { ...metadata.recipient, name: 'New Receiver', phone: '+263771234567' } });
  assert.equal((await q('select count(*)::int as n from shipment_events'))[0].n, 1);
});
await test('receiver endpoint rejects address/price changes and incomplete contacts', async () => {
  await assert.rejects(receiver({ name: 'X', phone: 'Y', address: 'Another city' }), /Only receiver/);
  await assert.rejects(receiver({ name: '', phone: 'Y' }), /required/);
});
await test('another customer and anonymous caller cannot edit receiver details', async () => {
  await uid(other); await assert.rejects(receiver({ name: 'X', phone: 'Y' }), /Booking not found/);
  await uid(''); await assert.rejects(receiver({ name: 'X', phone: 'Y' }), /Sign in/); await uid(owner);
});
await test('delivery stop cutoff applies even when shipment status is stale', async () => {
  await q('insert into driver_run_stops values($1,$2,$3,$4)', [stop, shipment, 'delivery', 'en_route']);
  await assert.rejects(receiver({ name: 'X', phone: 'Y' }), /Delivery has started/);
  await q('delete from driver_run_stops');
});
await test('closed, deleted and out-for-delivery bookings cannot be edited', async () => {
  for (const status of ['Out for Delivery', 'Delivered', 'Cancelled']) {
    await q('update shipments set status=$1', [status]); await assert.rejects(receiver({ name: 'X', phone: 'Y' }), /Delivery has started/);
  }
  await q("update shipments set status='Pending', collection_status='Awaiting Collection', deleted_at=now()");
  await assert.rejects(receiver({ name: 'X', phone: 'Y' }), /Booking not found/);
  await q('update shipments set deleted_at=null');
});
await q('insert into collection_slots values($1,$2,$3,$4,$5,$6,$7,null)', [shipment, '09:00', '11:00', '2026-10-02T09:00:00Z', '13:00', '15:00', dispatch]);
await test('acceptance keeps original preference and records a separate audit event', async () => {
  await accept();
  const row = (await q('select * from collection_slots'))[0];
  assert.equal(row.requested_start, '09:00:00'); assert.ok(row.customer_accepted_at);
  assert.equal((await q("select count(*)::int as n from shipment_events where event_type='collection_window_accepted'"))[0].n, 1);
});
await test('acceptance rejects a stale version, another customer and a closed collection', async () => {
  await assert.rejects(accept('2026-10-03T08:00:00Z'), /window changed/);
  await uid(other); await assert.rejects(accept(), /Booking not found/); await uid(owner);
  await q("update shipments set collection_status='Collected'"); await assert.rejects(accept(), /collection is closed/);
});
await test('privileged endpoints are not executable by anonymous callers', async () => {
  const rows = await q(`select has_function_privilege('anon','update_customer_receiver(uuid,jsonb)','EXECUTE') as receiver,
    has_function_privilege('anon','accept_collection_window(uuid,timestamptz)','EXECUTE') as slot`);
  assert.deepEqual(rows[0], { receiver: false, slot: false });
});
console.log(`${passed} database checks passed`);
await db.exec(`
create function public.is_operations_admin() returns boolean language sql stable as $$ select current_setting('test.staff', true) = 'true' $$;
create function public.is_finance_staff() returns boolean language sql stable as $$ select false $$;
create table driver_invoices(shipment_id uuid, line_items jsonb, subtotal numeric, discount numeric, tax numeric, total numeric,
 currency text, status text, due_date date, voided_at timestamptz, void_reason text, updated_at timestamptz);
`);
const paymentSource = fs.readFileSync('supabase/migrations/20260916120000_invoice_payment_status_and_verification.sql', 'utf8');
for (const name of ['invoice_numeric', 'invoice_subtotal', 'invoice_total', 'invoice_paid_amount', 'driver_invoice_status', 'sync_driver_invoice_from_shipment']) {
  const start = paymentSource.indexOf(`create or replace function public.${name}(`);
  assert.ok(start >= 0, `Missing ${name}`);
  const end = paymentSource.indexOf('$$;', start) + 3;
  await db.exec(paymentSource.slice(start, end));
}
await db.exec(fs.readFileSync('supabase/migrations/20261003144930_invoice_payment_recording_sync.sql', 'utf8'));
await q("select set_config('test.staff','true',false)");
await q('insert into driver_invoices(shipment_id,total,status) values($1,250,$2)', [shipment, 'unpaid']);
const payment = (amount, id = 'receipt-1') => q('select record_invoice_payment($1,$2::jsonb)', [shipment, JSON.stringify({ id, amount, method: 'Cash', date: '2026-10-03' })]);
await test('cash recording is idempotent on retries and keeps balances/driver status synchronized', async () => {
  await payment(100); await payment(100);
  let row = (await q('select metadata from shipments'))[0].metadata;
  assert.equal(row.invoice.payments.length, 1); assert.equal(row.invoice.paid, false);
  assert.equal((await q('select status from driver_invoices'))[0].status, 'partial');
  await payment(150, 'receipt-2');
  row = (await q('select metadata from shipments'))[0].metadata;
  assert.equal(row.invoice.payments.length, 2); assert.equal(row.invoice.paid, true);
  assert.equal((await q('select status from driver_invoices'))[0].status, 'paid');
  assert.deepEqual(row.collection, metadata.collection);
});
await test('invalid payments and unauthorized recording are rejected', async () => {
  await assert.rejects(payment(0), /more than zero/);
  await q("select set_config('test.staff','false',false)");
  await assert.rejects(payment(50), /access required/);
});
await test('driver synchronization failure rolls back the payment', async () => {
  await q("select set_config('test.staff','true',false)");
  await db.exec("create or replace function sync_driver_invoice_from_shipment(p_shipment_id uuid,p_invoice jsonb) returns text language sql as $$ select 'sync unavailable' $$;");
  const before = (await q('select metadata from shipments'))[0].metadata;
  await assert.rejects(payment(25, 'failed-receipt'), /synchronize driver invoice/);
  assert.deepEqual((await q('select metadata from shipments'))[0].metadata, before);
});
console.log(`${passed} total database checks passed`);
await db.close();
