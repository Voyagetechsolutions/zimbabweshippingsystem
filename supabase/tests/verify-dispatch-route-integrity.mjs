process.on('uncaughtException',e=>{console.error(e.message,e.where||'');process.exit(1);});
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite(),q=async(s,p=[])=>(await db.query(s,p)).rows;
await db.exec(`create role anon;create role authenticated;create schema auth;create schema private;
create function auth.uid() returns uuid language sql stable set search_path=public,auth as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table profiles(id uuid primary key,staff_active boolean default true,is_admin boolean default false,role text default 'driver',region text);
create function is_operations_admin() returns boolean language sql stable set search_path=public,auth as $$select coalesce((select is_admin from profiles where id=auth.uid()),false)$$;
create function private.admin_workspace_region() returns text language sql stable set search_path=public,auth as $$select region from profiles where id=auth.uid()$$;
create table collection_periods(id uuid primary key default gen_random_uuid(),name text,deleted_at timestamptz);
create table collection_schedules(id uuid primary key default gen_random_uuid(),route text,country text,approved boolean default true,deleted_at timestamptz);
create table route_collection_dates(id uuid primary key default gen_random_uuid(),schedule_id uuid,collection_period_id uuid,pickup_on date,published boolean default true,deleted_at timestamptz,created_at timestamptz default now());
create table driver_runs(id uuid primary key default gen_random_uuid(),driver_id uuid,status text default 'planned',run_date date default current_date,run_type text default 'pickup',route_name text,optimization_version integer default 0,updated_at timestamptz default now());
create table collection_runs(id uuid primary key default gen_random_uuid(),schedule_id uuid,route text,country text,collection_date date,driver_run_id uuid,status text default 'planned',deleted_at timestamptz,unique(schedule_id,collection_date));
create table shipments(id uuid primary key default gen_random_uuid(),user_id uuid,status text default 'Confirmed',collection_schedule_id uuid,collection_period_id uuid,collection_run_id uuid,assigned_driver_id uuid,driver_status text,metadata jsonb default '{}',created_at timestamptz default now()-interval '60 days',updated_at timestamptz,deleted_at timestamptz,collection_status text,customer_reference text,tracking_number text,pickup_latitude float8,pickup_longitude float8,pickup_address_verified boolean,pickup_geocode_precision text,collected_at timestamptz,collected_by uuid);
create table driver_run_stops(id uuid primary key default gen_random_uuid(),run_id uuid references driver_runs(id),shipment_id uuid references shipments(id),stop_type text default 'collection',stop_order integer,status text default 'planned',address text,latitude float8,longitude float8,updated_at timestamptz default now(),completed_at timestamptz,failure_reason text,failure_note text);
create table collection_submission_receipts(id uuid primary key default gen_random_uuid(),stop_id uuid,shipment_id uuid,confirmed boolean,invoice_snapshot jsonb,booking_snapshot jsonb,created_at timestamptz default now());
create table collection_completion_receipts(id uuid primary key,stop_id uuid unique,financial_receipt_id uuid,shipment_id uuid,driver_id uuid,invoice_snapshot jsonb,booking_snapshot jsonb);
create table collection_slots(shipment_id uuid,dispatch_start timestamptz,dispatch_end timestamptz,dispatch_set_at timestamptz,customer_accepted_at timestamptz);
create table notifications(user_id uuid,title text,message text,type text,related_id uuid,is_read boolean default false);
create table audit_logs(user_id uuid,action text,entity_type text,entity_id uuid,details jsonb);
create function private.collection_business_region(t text) returns text language sql immutable as $$select case when t in ('Ireland','IE') then 'Ireland' when t in ('UK','United Kingdom','England') then 'UK' end$$;
create function private.shipment_workspace_region(s shipments) returns text language sql stable set search_path=public,auth as $$select s.metadata->>'region'$$;
create function private.initial_shipment_workspace_region(s shipments) returns text language sql stable set search_path=public,auth as $$select s.metadata->>'region'$$;
create function private.regional_driver_run_visible(id uuid) returns boolean language sql stable set search_path=public,auth as $$select true$$;
create function private.regional_group_visible(id uuid) returns boolean language sql stable set search_path=public,auth as $$select true$$;
create function private.assert_regional_shipment(sid uuid) returns void language plpgsql set search_path=public,auth as $$begin if private.admin_workspace_region() is not null and (select metadata->>'region' from shipments where id=sid) is distinct from private.admin_workspace_region() then raise exception 'Wrong region';end if;end$$;
create function private.collection_office_access() returns boolean language sql stable set search_path=public,auth as $$select exists(select 1 from profiles where id=auth.uid() and staff_active and is_admin)$$;
create function private.collection_evidence_immutable() returns trigger language plpgsql set search_path=public,auth as $$begin raise exception 'Immutable';end$$;
create function private.collection_financial_snapshot(j jsonb) returns jsonb language sql immutable as $$select j$$;
create function parse_schedule_date(t text) returns date language sql immutable as $$select nullif(t,'')::date$$;
create function schedule_date_text(d date) returns text language sql immutable as $$select d::text$$;
create function canonical_route_name(t text) returns text language sql immutable as $$select upper(trim(t))$$;

`);
await db.exec(fs.readFileSync('supabase/migrations/20261203102614_collection_dispatch_integrity_and_route_order.sql','utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261203103449_checked_driver_route_optimisation.sql','utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261203102739_collection_recovery_private_policy.sql','utf8'));
await db.exec(`create trigger checked_period before insert or update of metadata,collection_schedule_id on shipments for each row execute function set_booking_period_from_date();
create trigger collection_receipt before update of status on driver_run_stops for each row execute function private.require_collection_receipt();`);
const id=()=>crypto.randomUUID(),driver=id(),other=id(),admin=id(),run=id(),shipment=id();
await q('insert into profiles(id) values($1),($2)',[driver,other]);await q('insert into profiles(id,is_admin) values($1,true)',[admin]);
const uid=async u=>q("select set_config('test.uid',$1,false)",[u]);await uid(driver);
await q('insert into driver_runs(id,driver_id) values($1,$2)',[run,driver]);
await q(`insert into shipments(id,assigned_driver_id,metadata) values($1,$2,'{"region":"UK"}')`,[shipment,driver]);
const stops=[id(),id(),id(),id()];
for(let i=0;i<4;i++)await q('insert into driver_run_stops(id,run_id,shipment_id,stop_order,status) values($1,$2,$3,$4,$5)',[stops[i],run,shipment,i+1,i===0||i===2?'completed':'planned']);
const snap=async()=>(await q('select driver_route_snapshot($1) r',[run]))[0].r;
let revision=(await snap()).revision;
const originalDone=await q("select id,stop_order,updated_at from driver_run_stops where status='completed' order by id");
await q('select reorder_driver_route($1,$2,$3)',[run,[stops[3],stops[1]],revision]);
assert.deepEqual(await q("select id,stop_order,updated_at from driver_run_stops where status='completed' order by id"),originalDone);
assert.equal((await q('select stop_order from driver_run_stops where id=$1',[stops[3]]))[0].stop_order,2);
await q('select reorder_driver_route($1,$2,$3)',[run,[stops[3],stops[1]],revision]); // lost acknowledgement replay
await assert.rejects(q('select reorder_driver_route($1,$2,$3)',[run,[stops[1],stops[3]],revision]),/Dispatch changed/);
revision=(await snap()).revision;
for(const ids of [[stops[1],stops[1]],[stops[1]],[stops[0],stops[1]],[stops[1],id()]])await assert.rejects(q('select reorder_driver_route($1,$2,$3)',[run,ids,revision]),/unfinished stop/);
await uid(other);await assert.rejects(snap(),/not assigned/);await uid(driver);
await q("update driver_runs set status='completed' where id=$1",[run]);await assert.rejects(q('select reorder_driver_route($1,$2,null)',[run,[stops[1],stops[3]]]),/closed/);await q("update driver_runs set status='planned' where id=$1",[run]);
console.log('PASS route authorization, completed history, duplicate/missing/foreign stop rejection, concurrency and lost acknowledgement');
const uk=id(),ie=id(),periodUK=id(),periodIE=id(),dateUK=id(),dateIE=id();
const future=(await q("select (current_date+10)::text d"))[0].d;
await q("insert into collection_periods(id,name) values($1,'UK December'),($2,'Ireland December')",[periodUK,periodIE]);
await q("insert into collection_schedules(id,route,country) values($1,'NORTHAMPTON','United Kingdom'),($2,'DUBLIN','Ireland')",[uk,ie]);
await q('insert into route_collection_dates(id,schedule_id,collection_period_id,pickup_on) values($1,$2,$3,$7),($4,$5,$6,$7)',[dateUK,uk,periodUK,dateIE,ie,periodIE,future]);
assert.equal((await q('select count(*)::int n from collection_runs'))[0].n,2);
const booked=id(),metadata={region:'UK',sender:{postalCode:'NN3 2RQ',country:'United Kingdom'},collection:{date:future,route:'NORTHAMPTON'}};
await uid(admin);const g=(await q('select id from collection_runs where schedule_id=$1',[uk]))[0].id;
await q('update collection_runs set driver_run_id=$1 where id=$2',[run,g]);
await q('insert into shipments(id,user_id,collection_schedule_id,metadata) values($1,$2,$3,$4)',[booked,admin,uk,metadata]);
assert.equal((await q('select collection_period_id from shipments where id=$1',[booked]))[0].collection_period_id,periodUK);
await assert.rejects(q('update shipments set collection_schedule_id=$1 where id=$2',[ie,booked]),/collection country/);
await q('select attach_shipment_to_run($1)',[booked]);
assert.equal((await q('select count(*)::int n from driver_run_stops where shipment_id=$1',[booked]))[0].n,1);
await q('select attach_shipment_to_run($1)',[booked]);assert.equal((await q('select count(*)::int n from driver_run_stops where shipment_id=$1',[booked]))[0].n,1);
const day2=(await q("select (current_date+11)::text d"))[0].d,next=id();await q('insert into route_collection_dates(id,schedule_id,collection_period_id,pickup_on) values($1,$2,$3,$4)',[next,uk,periodUK,day2]);
const stop=(await q('select id from driver_run_stops where shipment_id=$1',[booked]))[0].id;
await q("select transfer_collection($1,$2,'Customer requested a new date')",[stop,next]);
assert.equal((await q('select status from driver_run_stops where id=$1',[stop]))[0].status,'failed');
assert.equal((await q('select metadata from shipments where id=$1',[booked]))[0].metadata.collection.date,day2);
await assert.rejects(q("select transfer_collection($1,$2,'Try moving country')",[stop,dateIE]),/booking country/);
console.log('PASS schedule-derived periods, overlapping country dates, published draft groups, idempotent stop creation and transactional transfer');
const recovery=id(),receipt=id(),financial=id(),inv={items:[{description:'Drum',quantity:1,unitPrice:310}],driverConfirmedAt:'2026-11-13',payments:[{id:'original-cash',amount:310}]};
await q('insert into shipments(id,user_id,metadata) values($1,$2,$3)',[recovery,admin,{region:'UK',invoice:inv,driverCollection:{stopId:receipt}}]);
await q("insert into driver_run_stops(id,run_id,shipment_id,stop_order,status) values($1,$2,$3,6,'arrived')",[receipt,run,recovery]);
await q('insert into collection_submission_receipts(id,stop_id,shipment_id,confirmed,invoice_snapshot,booking_snapshot) values($1,$2,$3,true,$4,\'{}\')',[financial,receipt,recovery,inv]);
await assert.rejects(q("select recover_collection_completion($1,$2,'Checked paper evidence',now())",[receipt,{...inv,changed:true}]),/Invoice changed/);
await q("select recover_collection_completion($1,$2,'Checked original signed collection proof',now())",[receipt,inv]);
assert.deepEqual((await q('select metadata from shipments where id=$1',[recovery]))[0].metadata.invoice,inv);
assert.equal((await q('select count(*)::int n from collection_completion_receipts where stop_id=$1',[receipt]))[0].n,1);
await q("select recover_collection_completion($1,$2,'Checked original signed collection proof',now())",[receipt,inv]);
await uid(other);await assert.rejects(q("select recover_collection_completion($1,$2,'Invented evidence must be rejected',now())",[receipt,inv]),/office/);
console.log('PASS evidence-based recovery, stale invoice rejection, immutable cash/invoice preservation and idempotency');
for(const name of ['driver_route_snapshot(uuid)','reorder_driver_route(uuid,uuid[],text)','transfer_collection(uuid,uuid,text)','recover_collection_completion(uuid,jsonb,text,timestamptz)','request_collection_sync(uuid)','collection_transfer_choices(uuid)'])assert.equal((await q("select has_function_privilege('anon',$1,'EXECUTE') allowed",[name]))[0].allowed,false);
console.log('PASS anonymous RPC access denied');
const beforeBackfill=await q('select id,metadata from shipments order by id');
await q('delete from collection_runs where schedule_id=$1',[ie]);
await db.exec(fs.readFileSync('supabase/migrations/20261203104331_existing_published_collection_groups.sql','utf8'));
assert.equal((await q('select count(*)::int n from collection_runs where schedule_id=$1',[ie]))[0].n,1);
assert.deepEqual(await q('select id,metadata from shipments order by id'),beforeBackfill);
await uid(admin);assert.ok(Array.isArray((await q('select collection_dispatch_exceptions() report'))[0].report));
console.log('PASS existing future date backfill preserves all shipment/financial metadata and exceptions report executes');

await db.exec(`
  alter table profiles add column full_name text, add column email text;
  alter table shipments add column origin text, add column destination text, add column customer_id uuid,
    add column goods_description text, add column can_modify boolean, add column can_cancel boolean;
  create table payments(id uuid primary key default gen_random_uuid(), shipment_id uuid, amount numeric,
    currency text, payment_method text, payment_status text, transaction_id text unique);
  create table receipts(shipment_id uuid, payment_id uuid, receipt_number text unique, amount numeric,
    currency text, payment_method text, status text, sender_details jsonb, recipient_details jsonb,
    shipment_details jsonb, payment_info jsonb, collection_info jsonb);
  create table custom_quotes(user_id uuid, shipment_id uuid, name text, email text, phone_number text not null,
    sender_details jsonb, description text, quote_items jsonb, category text, request_type text,
    status text, currency text, image_urls text[]);
  create table app_configuration(key text,value jsonb,active boolean);
  create function is_finance_staff() returns boolean language sql stable as $$select false$$;
  create function postcode_collection_route(postcode text) returns text language sql immutable as $$
    select case when postcode ilike 'NN%' then 'NORTHAMPTON' end
  $$;
  create or replace function private.regional_group_visible(id uuid) returns boolean language sql stable as $$
    select exists(select from public.collection_runs r where r.id=$1
      and private.collection_business_region(r.country)=private.admin_workspace_region())
  $$;
  create or replace function parse_schedule_date(t text) returns date language sql immutable as $$
    select case when t ~ '^\\d{4}-\\d{2}-\\d{2}$' then t::date end
  $$;
`);
await db.exec(fs.readFileSync('supabase/migrations/20261020081410_ireland_city_collection_routes.sql','utf8'));
await db.exec(`create trigger aa_booking_postcode_route before insert or update of metadata,collection_schedule_id
  on shipments for each row execute function enforce_booking_postcode_route()`);
await db.exec(fs.readFileSync('supabase/migrations/20261214120023_booking_collection_selection.sql','utf8'));

const options = (await q("select booking_collection_options('United Kingdom','NN17 1AA','Nottingham') routes"))[0].routes;
assert.deepEqual(options.map(route => route.id), [uk]);
assert.deepEqual(options[0].dates.map(date => date.id), [dateUK,next]);
assert.deepEqual((await q("select booking_collection_options('United Kingdom','NN17','Corby') routes"))[0].routes, []);
assert.equal((await q("select private.valid_booking_pickup_postcode('Ireland','D6W FA12') ok"))[0].ok, true);
await q(`insert into app_configuration values ('route_templates','{"ireland":[{"route":"DUBLIN","cities":["Dublin"]}]}',true)`);
assert.equal((await q("select booking_collection_options('Ireland','D01 F2P8','Dublin') routes"))[0].routes[0].id, ie);
assert.deepEqual((await q("select booking_collection_options('Ireland','D01 F2P8','Cork') routes"))[0].routes, []);

const manualBooking = {
  tracking_number: 'QA-STAFF-BOOKING', collection_schedule_id: uk, status: 'Booking Confirmed',
  metadata: { region:'UK', sender:{country:'United Kingdom',city:'Corby',postcode:'NN17 1AA'},
    collection:{route:'NORTHAMPTON',date:day2,dateId:next} },
};
const book = async (booking, receiptNumber = 'QA-RECEIPT') => (await q('select create_staff_booking($1,$2,$3) booking', [
  booking, { amount:280,currency:'GBP',payment_method:'standard',transaction_id:booking.tracking_number },
  { receipt_number:receiptNumber },
]))[0].booking;
await uid(other);
await assert.rejects(book(manualBooking), /cannot create a booking/);
await uid(admin);
await q("update profiles set region='Company' where id=$1",[admin]);
const planned = id();
await q('insert into driver_runs(id,driver_id,run_date) values($1,$2,$3)',[planned,driver,day2]);
await q('update collection_runs set driver_run_id=$1 where schedule_id=$2 and collection_date=$3',[planned,uk,day2]);
const savedBooking = await book(manualBooking);
assert.ok(savedBooking.collectionRunId);
assert.deepEqual(await book(manualBooking),savedBooking);
assert.equal((await q('select count(*)::int count from payments where shipment_id=$1',[savedBooking.shipmentId]))[0].count,1);
assert.equal((await q('select count(*)::int count from receipts where shipment_id=$1',[savedBooking.shipmentId]))[0].count,1);
assert.equal((await q('select count(*)::int count from driver_run_stops where shipment_id=$1 and run_id=$2',[savedBooking.shipmentId,planned]))[0].count,1);
await assert.rejects(book({...manualBooking,tracking_number:'QA-FAILED-RECEIPT'}), /duplicate key/);
assert.equal((await q("select count(*)::int count from shipments where tracking_number='QA-FAILED-RECEIPT'"))[0].count,0);
assert.equal((await q("select count(*)::int count from payments where transaction_id='QA-FAILED-RECEIPT'"))[0].count,0);
await assert.rejects(book({...manualBooking,tracking_number:'QA-WRONG-ROUTE',collection_schedule_id:ie}), /serves this pickup address/);
await assert.rejects(book({...manualBooking,tracking_number:'QA-STALE-DATE',metadata:{...manualBooking.metadata,
  collection:{route:'NORTHAMPTON',date:day2,dateId:dateUK}}}), /published date/);

const guest = { ...manualBooking.metadata, source:'website_booking', bookingSelectionVersion:1,
  sender:{...manualBooking.metadata.sender,phone:'07123456789'}, items:{otherItems:[{quantity:2,description:'Camp chairs'}]} };
await uid('');
await assert.rejects(q("insert into shipments(metadata) values ('{\"source\":\"website_booking\",\"sender\":{\"country\":\"Ireland\"}}')"), /complete pickup postcode/);
const guestId = (await q('insert into shipments(metadata, collection_schedule_id) values($1,$2) returning id',[guest,uk]))[0].id;
assert.equal((await q('select user_id from custom_quotes where shipment_id=$1',[guestId]))[0].user_id,null);
const reviewId = (await q('insert into shipments(metadata,created_at) values($1,now()) returning id',[{
  ...guest, items:{}, sender:{...guest.sender,postcode:'ZZ1 1AA'}, collection:{},
}]))[0].id;
assert.equal((await q('select collection_run_id from shipments where id=$1',[reviewId]))[0].collection_run_id,null);
await uid(admin);
const calendar = (await q('select collection_calendar($1,$2) calendar',[future,day2]))[0].calendar;
assert.equal(calendar.groups.find(group => group.id === savedBooking.collectionRunId).date,day2);
assert.ok(calendar.groups.find(group => group.id === savedBooking.collectionRunId).count >= 2);
assert.ok(calendar.needsReview > 0);
await q("update profiles set is_admin=false, region='UK' where id=$1",[admin]);
const regionalBooking = await book({...manualBooking,tracking_number:'QA-REGIONAL-BOOKING'},'QA-REGIONAL-RECEIPT');
assert.equal(regionalBooking.collectionRunId,savedBooking.collectionRunId);
await q("update profiles set is_admin=false, region='Ireland' where id=$1",[admin]);
assert.ok((await q('select collection_calendar($1,$2) calendar',[future,day2]))[0].calendar.groups.every(group => group.route !== 'NORTHAMPTON'));
await assert.rejects(book(manualBooking), /cannot create a booking/);
console.log('PASS booking postcode, filtered date options, exact route/date attachment, atomic staff save, retry, guest quote and calendar access');

await db.exec(`
  create table route_collection_claims(id uuid default gen_random_uuid(),shipment_id uuid,driver_id uuid,
    stop_id uuid,status text,claimed_at timestamptz);
  alter table collection_schedules add column pickup_date text;
  create function shipment_goods_summary(description text, metadata jsonb) returns text language sql immutable
    as $$select coalesce(description,'')$$;
`);
await db.exec(fs.readFileSync('supabase/migrations/20261214121325_preserve_collection_region.sql','utf8'));
await uid(admin);
await q("update profiles set is_admin=true, region='Company' where id=$1",[admin]);
const irelandGroup = (await q('select id from collection_runs where schedule_id=$1',[ie]))[0].id;
await assert.rejects(q('update shipments set collection_run_id=$1 where id=$2',[irelandGroup,savedBooking.shipmentId]), /saved region/);
const irelandBooking = (await q('insert into shipments(metadata,collection_schedule_id) values($1,$2) returning id', [{
  source:'customer_app', region:'Ireland', sender:{country:'Ireland',city:'Dublin',postcode:'D01 F2P8'},
  collection:{route:'DUBLIN',date:future,dateId:dateIE},
},ie]))[0].id;
await assert.rejects(q('update shipments set collection_run_id=$1 where id=$2',[savedBooking.collectionRunId,irelandBooking]), /saved region/);
await assert.rejects(q("update collection_runs set country='Ireland' where id=$1",[savedBooking.collectionRunId]), /group's region/);
await assert.rejects(q("update collection_schedules set country='Ireland' where id=$1",[uk]), /current region/);
await q("update collection_schedules set country='England' where id=$1",[uk]);
// Current edits are rejected. Seed a legacy inconsistent address in the fixture
// to verify the driver's display uses the saved regional record anyway.
await assert.rejects(q("update shipments set metadata=jsonb_set(metadata,'{sender,country}','\"Ireland\"') where id=$1",[savedBooking.shipmentId]), /country conflicts/);
await db.exec('alter table shipments disable trigger aa_booking_postcode_route_update');
await q("update shipments set metadata=jsonb_set(metadata,'{sender,country}','\"Ireland\"') where id=$1",[savedBooking.shipmentId]);
await db.exec('alter table shipments enable trigger aa_booking_postcode_route_update');
await uid(driver);
const feed = (await q('select driver_collection_feed(1,$1) days',[day2]))[0].days;
assert.equal(feed[0].collections.find(item => item.shipmentId === savedBooking.shipmentId).country,'United Kingdom');
assert.equal(feed[0].collections.find(item => item.shipmentId === savedBooking.shipmentId).route,'NORTHAMPTON');

await uid(admin);
await q("update profiles set is_admin=false, region='UK' where id=$1",[admin]);
await db.exec(`create or replace function private.regional_group_visible(id uuid) returns boolean language sql stable as $$
  select exists(select from public.collection_runs r where r.id=$1 and r.driver_run_id is null
    and private.collection_business_region(r.country)=private.admin_workspace_region())
$$;`);
const retained = (await q('select collection_calendar($1,$2) calendar',[day2,day2]))[0].calendar.groups
  .find(group => group.id === savedBooking.collectionRunId);
assert.equal(retained.status,'review');
assert.equal(retained.driverRunId,null);
assert.ok(retained.count >= 2);
await q("update profiles set region='Ireland' where id=$1",[admin]);
assert.ok((await q('select collection_calendar($1,$2) calendar',[day2,day2]))[0].calendar.groups
  .every(group => group.id !== savedBooking.collectionRunId));
console.log('PASS cross-region writes are rejected; calendar retains scoped counts and driver feed uses the saved region');
await db.close();
