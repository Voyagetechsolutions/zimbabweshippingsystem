process.on('uncaughtException',error=>{console.error(error.message,error.where||'');process.exit(1);});
// Isolated PostgreSQL checks; never reads or writes the live project.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite(),q=async(sql,args=[])=>(await db.query(sql,args)).rows;
let passed=0;const test=async(name,fn)=>{await fn();console.log('PASS',name);passed++;};
const owner='11111111-1111-1111-1111-111111111111',admin='22222222-2222-2222-2222-222222222222',driver='33333333-3333-3333-3333-333333333333';
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function public.is_operations_admin() returns boolean language sql stable as $$select current_setting('test.admin',true)='true'$$;
create function public.is_finance_staff() returns boolean language sql stable as $$select false$$;
create table profiles(id uuid primary key,role text,is_admin boolean,notification_preferences jsonb);
create table app_configuration(key text primary key,value jsonb,updated_at timestamptz);
create function config_number(p_key text,p_field text,p_default numeric) returns numeric language sql stable as $$select coalesce((select (value->>p_field)::numeric from app_configuration where key=p_key),p_default)$$;
create table catalogue_items(id text primary key,label text,price_ie numeric,price_uk numeric,active boolean default true);
create table collection_periods(id uuid primary key default gen_random_uuid(),name text,month text,year integer,created_at timestamptz default now(),deleted_at timestamptz);
create table collection_schedules(id uuid primary key default gen_random_uuid(),route text,country text,pickup_on date,collection_period_id uuid,deleted_at timestamptz);
create table route_collection_dates(id uuid primary key default gen_random_uuid(),schedule_id uuid,collection_period_id uuid,pickup_on date,published boolean default true,created_by uuid,updated_at timestamptz,deleted_at timestamptz,created_at timestamptz default now(),unique(schedule_id,pickup_on));
create table shipments(id uuid primary key default gen_random_uuid(),user_id uuid,customer_reference text default 'TEST',tracking_number text default 'TRACK',status text default 'Pending',collection_status text default 'Awaiting Collection',driver_status text,assigned_driver_id uuid,collection_schedule_id uuid,collection_period_id uuid,collection_run_id uuid,origin text,destination text,metadata jsonb default '{}',goods_description text,can_modify boolean,seals_requested integer,pickup_latitude float,pickup_longitude float,updated_at timestamptz,deleted_at timestamptz);
create table customer_addresses(id uuid primary key,user_id uuid);
create table driver_runs(id uuid primary key default gen_random_uuid(),driver_id uuid,run_date date,status text,run_type text,route_name text,created_by uuid,updated_at timestamptz,completed_at timestamptz,unique(driver_id,run_date));
create table driver_run_stops(id uuid primary key default gen_random_uuid(),run_id uuid,shipment_id uuid,stop_order integer,stop_type text,status text,address text,latitude float,longitude float,recipient_name text,failure_reason text,failure_note text,created_at timestamptz default now(),updated_at timestamptz,unique(run_id,shipment_id),unique(run_id,stop_order));
create table driver_invoices(id uuid default gen_random_uuid(),shipment_id uuid,invoice_number text,currency text,line_items jsonb,subtotal numeric,discount numeric,tax numeric,total numeric,notes text,status text,due_date date,voided_at timestamptz,void_reason text,updated_at timestamptz);
create table collection_slots(shipment_id uuid primary key,dispatch_start time,dispatch_end time,dispatch_set_at timestamptz,customer_accepted_at timestamptz,reminder_sent_at timestamptz);
create table notifications(id uuid default gen_random_uuid(),user_id uuid,title text,message text,type text,related_id uuid,is_read boolean default false);
create table shipment_events(shipment_id uuid,event_type text,actor_id uuid,details jsonb);
create function create_customer_booking(p jsonb) returns jsonb language plpgsql as $$declare v_id uuid;begin insert into shipments(user_id,metadata,collection_schedule_id) values(auth.uid(),jsonb_build_object('sender',p->'sender','recipient',p->'recipient','collection',jsonb_build_object('date',p->>'collectionDate'),'invoice',jsonb_build_object('items','[]'::jsonb,'currency',case when p->>'country'='Ireland' then 'EUR' else 'GBP' end)),nullif(p->>'scheduleId','')::uuid) returning id into v_id;return jsonb_build_object('id',v_id);end$$;
create function create_public_booking(p jsonb) returns jsonb language plpgsql as $$declare v_id uuid;begin insert into shipments(user_id,metadata,collection_schedule_id) values(auth.uid(),p->'metadata',nullif(p->>'collectionScheduleId','')::uuid) returning id into v_id;return jsonb_build_object('shipmentId',v_id,'amount',p->'amount');end$$;
create function create_customer_booking_legacy(p jsonb) returns jsonb language sql as $$select p$$;
create function create_customer_booking_v2(p jsonb) returns jsonb language sql as $$select p$$;
create function create_customer_booking_v3(p jsonb) returns jsonb language sql as $$select p$$;
create function shipment_collection_date(p_schedule_id uuid,p_metadata jsonb) returns date language sql as $$select null::date$$;
create function ensure_collection_slot(p_shipment_id uuid) returns uuid language sql as $$select p_shipment_id$$;
`);
const install=async(file,name)=>{const s=fs.readFileSync(file,'utf8'),a=s.indexOf(`create or replace function public.${name}(`);assert.ok(a>=0,name);const b=s.indexOf('$$;',a)+3;await db.exec(s.slice(a,b));};
await install('supabase/migrations/20260810_driver_route_collections.sql','parse_schedule_date');
await install('supabase/migrations/20260911120000_choosable_collection_dates.sql','schedule_date_text');
for(const name of ['invoice_numeric','invoice_subtotal','invoice_total','invoice_paid_amount','invoice_payments_with_ids','driver_invoice_status','sync_driver_invoice_from_shipment','save_shipment_invoice'])await install('supabase/migrations/20260916120000_invoice_payment_status_and_verification.sql',name);
await db.exec(fs.readFileSync('supabase/migrations/20261003144930_invoice_payment_recording_sync.sql','utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261007132411_booking_operations_financial_reporting.sql','utf8'));
await q('insert into auth.users values($1),($2),($3)',[owner,admin,driver]);
await q("insert into profiles values($1,'customer',false,'{}'),($2,'admin',true,'{}'),($3,'driver',false,'{}')",[owner,admin,driver]);
await db.exec(`insert into app_configuration(key,value) values('booking_fees','{"doorDeliveryPerAddress":25,"doorDeliveryIreland":35,"metalDrumPurchase":40,"plasticDrumPurchase":50}');insert into catalogue_items values('plastic_drum','Drum shipping',180,150,true),('metal_drum','Metal drum shipping',180,150,true),('trunk','Trunk',220,220,true),('seal','Metal coded seal',6,5,true);`);
const uid=async(id,isAdmin=false)=>{await q("select set_config('test.uid',$1,false),set_config('test.admin',$2,false)",[id,String(isAdmin)]);};
await uid(owner);
const draft={country:'Ireland',items:{plastic_drum:2},sealsRequested:1,deliveryMethod:'door',sender:{firstName:'A',lastName:'B',country:'Ireland',phone:'1'},recipient:{name:'R',phone:'2',address:'Road',city:'Harare'},paymentMethod:'Pay on Arrival'};
const book=async(p=draft)=>(await q('select create_customer_booking($1::jsonb) as result',[JSON.stringify(p)]))[0].result;
await db.exec(fs.readFileSync('supabase/migrations/20261009190007_ireland_customer_booking_prices.sql','utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261010052530_customer_shipment_edit_items.sql','utf8'));

const edit=async(id,p)=>(await q('select update_customer_shipment($1,$2::jsonb) as result',[id,JSON.stringify(p)]))[0].result;
const row=async(id)=>(await q('select * from shipments where id=$1',[id]))[0];
const qty=(m,label)=>m.invoice.items.filter(l=>l.description===label).reduce((n,l)=>n+Number(l.quantity),0);
const id=(await book({...draft,purchaseDrums:{type:'metal',quantity:1}})).id;
await test('legacy purchase survives adding independent plastic drums',async()=>{
 await edit(id,{...draft,purchaseDrums:{metal:1,plastic:2},goodsDescription:'Mixed drums'});
 const s=await row(id);assert.deepEqual(s.metadata.purchasedDrums,{metal:1,plastic:2});assert.equal(qty(s.metadata,'Metal drum purchased from us'),1);assert.equal(qty(s.metadata,'Plastic barrel purchased from us'),2);assert.equal(s.metadata.invoice.items.find(l=>l.description==='Plastic barrel purchased from us').unitPrice,60);
});
await test('removing metal preserves plastic and subsequent saves persist',async()=>{
 await edit(id,{...draft,purchaseDrums:{metal:0,plastic:3}});const s=await row(id);assert.deepEqual(s.metadata.bookingDraft.purchaseDrums,{metal:0,plastic:3});assert.equal(qty(s.metadata,'Plastic barrel purchased from us'),3);assert.equal(qty(s.metadata,'Metal drum purchased from us'),0);
});
await test('updated contacts, addresses, quantities, description and payment share one saved record',async()=>{
 const p={...draft,sender:{...draft.sender,firstName:'New',lastName:'Sender'},recipient:{name:'New Receiver',phone:'77',address:'New Street',city:'Bulawayo'},items:{plastic_drum:4,metal_drum:1},purchaseDrums:{metal:1,plastic:2},sealsRequested:3,goodsDescription:'Changed goods',paymentMethod:'Cash on Collection',origin:'Ireland: New Street',destination:'New Street, Bulawayo'};
 const r=await edit(id,p);const s=await row(id);assert.equal(r.id,id);assert.equal(s.metadata.sender.name,'New Sender');assert.deepEqual(s.metadata.sender,s.metadata.senderDetails);assert.deepEqual(s.metadata.recipient,s.metadata.recipientDetails);assert.equal(s.metadata.recipient.name,'New Receiver');assert.equal(s.destination,p.destination);assert.equal(s.goods_description,p.goodsDescription);assert.equal(s.metadata.pricing.paymentMethod,p.paymentMethod);assert.equal(s.metadata.sealsRequested,3);assert.equal(qty(s.metadata,'Drum shipping'),4);
});
await test('new mixed drum bookings retain both purchase types and accurate server totals',async()=>{
 const n=await book({...draft,purchaseDrums:{metal:1,plastic:2}});const s=await row(n.id);assert.deepEqual(s.metadata.purchasedDrums,{metal:1,plastic:2});assert.equal(s.metadata.pricing.estimatedTotal,581);
});
await test('legacy single purchase payload remains compatible',async()=>{
 const n=await book({...draft,purchaseDrums:{type:'plastic',quantity:2}});assert.equal(qty((await row(n.id)).metadata,'Plastic barrel purchased from us'),2);
});
await test('invalid drum quantities, missing contacts and unsafe catalogue items are rejected',async()=>{
 for(const purchaseDrums of [{metal:-1,plastic:0},{metal:1.5,plastic:0},{metal:501,plastic:0},{type:'invalid',quantity:1}])await assert.rejects(edit(id,{...draft,purchaseDrums}),/quantities|type/);
 await assert.rejects(edit(id,{recipient:{name:'',phone:''}}),/Receiver/);
 await assert.rejects(edit(id,{...draft,items:{unknown:1}}),/approved quote/);
});
await test('unchanged past collection date does not block contact edits',async()=>{
 const schedule=(await q("insert into collection_schedules(route,country) values('Dublin','Ireland') returning id"))[0].id;
 await q("update shipments set metadata=metadata||jsonb_build_object('collection',jsonb_build_object('date','October 1st, 2026','route','Dublin','scheduleId',$2::text)) where id=$1",[id,schedule]);
 await edit(id,{recipient:{...draft.recipient,name:'Date kept'},route:'Dublin',collectionDate:'October 1st, 2026',scheduleId:schedule});assert.equal((await row(id)).metadata.recipient.name,'Date kept');
 await assert.rejects(edit(id,{recipient:draft.recipient,route:'Dublin',collectionDate:'October 2nd, 2026',scheduleId:schedule}),/published upcoming/);
});
await test('issued invoice accepts additions while preserving negotiated prices and receipts',async()=>{
 const m=(await row(id)).metadata; m.invoice.invoiceNumber='INV-EXISTING';m.invoice.items.find(l=>l.description==='Drum shipping').unitPrice=100;m.invoice.payments=[{id:'receipt',amount:100,method:'cash'}];m.invoice.paid=false;
 await q('update shipments set metadata=$2::jsonb where id=$1',[id,JSON.stringify(m)]);
 await q("insert into driver_invoices(shipment_id,invoice_number,currency,line_items,discount,total,status) values($1,'INV-EXISTING','EUR',$2::jsonb,0,0,'unpaid')",[id,JSON.stringify(m.invoice.items)]);
 const p={...draft,items:{plastic_drum:5,metal_drum:1},sealsRequested:3,purchaseDrums:{metal:1,plastic:2}};await edit(id,p);
 const n=(await row(id)).metadata;assert.equal(n.invoice.invoiceNumber,'INV-EXISTING');assert.deepEqual(n.invoice.payments,m.invoice.payments);assert.deepEqual(n.invoice.items[0],m.invoice.items[0]);assert.equal(qty(n,'Drum shipping'),5);assert.equal(n.invoice.items.find(l=>l.description==='Drum shipping'&&l.quantity===1).unitPrice,180);
 const driver=(await q('select * from driver_invoices where shipment_id=$1',[id]))[0];assert.deepEqual(driver.line_items,n.invoice.items);assert.equal(Number(driver.total),n.pricing.estimatedTotal);
 await edit(id,p);assert.deepEqual((await row(id)).metadata.invoice.items,n.invoice.items);
});
await test('existing delivery labels and different seal capitalization do not duplicate charges',async()=>{
 const m=(await row(id)).metadata;m.invoice.items=m.invoice.items.map(l=>l.description.startsWith('Zimbabwe door delivery')?{...l,description:'Zimbabwe door delivery (1 address)'}:l.description==='Metal coded seal'?{...l,description:'Metal Coded Seal'}:l);
 await q('update shipments set metadata=$2::jsonb where id=$1',[id,JSON.stringify(m)]);
 await edit(id,{...draft,items:{plastic_drum:5,metal_drum:1},sealsRequested:3,purchaseDrums:{metal:1,plastic:2}});
 assert.deepEqual((await row(id)).metadata.invoice.items,m.invoice.items);
});
await test('issued invoice cannot lose billed quantities and collection cutoff remains enforced',async()=>{
 await assert.rejects(edit(id,{...draft,items:{plastic_drum:1}}),/cannot be reduced/);
 await q("update shipments set collection_status='Collected' where id=$1",[id]);await assert.rejects(edit(id,{recipient:draft.recipient}),/Collection has started/);await q("update shipments set collection_status='Awaiting Collection' where id=$1",[id]);
});
await test('historical UK trunks are retained unchanged while new additions remain forbidden',async()=>{
 await uid(owner);const n=await book({...draft,items:{trunk:1}});const m=(await row(n.id)).metadata;m.sender.country='United Kingdom';m.bookingDraft.country='United Kingdom';m.invoice.currency='GBP';
 await q('update shipments set metadata=$2::jsonb where id=$1',[n.id,JSON.stringify(m)]);
 await edit(n.id,{...draft,sender:{...draft.sender,country:'United Kingdom'},items:{trunk:1,plastic_drum:1}});assert.equal(qty((await row(n.id)).metadata,'Trunk'),1);
 await assert.rejects(edit(n.id,{...draft,sender:{...draft.sender,country:'United Kingdom'},items:{trunk:2,plastic_drum:1}}),/Trunks/);
});
await test('other customers and anonymous users cannot edit bookings or call pricing helpers',async()=>{
 await uid(driver);await assert.rejects(edit(id,{recipient:draft.recipient}),/Booking not found/);await uid('');await assert.rejects(edit(id,{recipient:draft.recipient}),/Sign in/);
 const access=(await q("select has_function_privilege('anon','update_customer_shipment(uuid,jsonb)','EXECUTE') as edit,has_function_privilege('authenticated','normalize_drum_purchases(jsonb)','EXECUTE') as normalize"))[0];assert.deepEqual(access,{edit:false,normalize:false});
});
await db.exec(`create schema if not exists private;
alter table app_configuration add column audience text default 'public',add column description text,add column active boolean default true;
alter table catalogue_items add column note text,add column description text,add column category text default 'shipment',add column sort_order integer default 0;
create or replace function public.is_staff_member() returns boolean language sql stable as $$select false$$;`);
await db.exec(fs.readFileSync('supabase/migrations/20261130164002_database_quantity_shipping_prices.sql','utf8'));
const priceLines=async(p)=>(await q('select reprice_booking_items($1::jsonb,\'[]\') lines',[JSON.stringify({country:'United Kingdom',deliveryMethod:'self_collection',...p})]))[0].lines;
for(const [quantity,unit] of [[1,280],[2,260],[3,260],[4,260],[5,250],[6,250]])await test(`UK ${quantity} shipping drums use £${unit} each from database tiers`,async()=>{
 const lines=await priceLines({items:{plastic_drum:quantity}});assert.equal(lines[0].unitPrice,unit);assert.equal(lines[0].quantity*lines[0].unitPrice,quantity*unit);
});
await test('mixed metal/plastic quantities share a tier and empty drum purchases do not count toward it',async()=>{
 let lines=await priceLines({items:{plastic_drum:2,metal_drum:3}});assert.deepEqual(lines.map(l=>l.unitPrice),[250,250]);
 lines=await priceLines({items:{plastic_drum:1},purchaseDrums:{metal:5,plastic:0},sealsRequested:1,deliveryMethod:'door'});
 assert.equal(lines.find(l=>l.description==='Drum shipping').unitPrice,280);
 assert.equal(lines.find(l=>l.description==='Metal drum purchased from us').unitPrice,40);
 assert.equal(lines.find(l=>l.description==='Metal coded seal').unitPrice,5);
 assert.equal(lines.find(l=>l.description.startsWith('Zimbabwe door delivery')).unitPrice,25);
});
await test('Ireland retains its catalogue shipping price at every quantity',async()=>{
 for(const quantity of [1,2,4,5,6])assert.equal((await priceLines({country:'Ireland',items:{plastic_drum:quantity}}))[0].unitPrice,180);
});
await uid(owner);
const tierBooking=(await book({...draft,country:'United Kingdom',sender:{...draft.sender,country:'United Kingdom'},items:{plastic_drum:2,metal_drum:3},sealsRequested:0,deliveryMethod:'self_collection',paymentMethod:'Bank Transfer'})).id;
const savedTierInvoice=(await row(tierBooking)).metadata.invoice;
await test('new booking invoice agrees with the displayed five-drum tier',async()=>{assert.equal(savedTierInvoice.items.reduce((n,l)=>n+l.quantity*l.unitPrice,0),1250);});
await test('one database configuration change updates server pricing and public catalogue without rewriting old invoices',async()=>{
 const updated={UK:[{minQuantity:1,maxQuantity:1,unitPrice:301},{minQuantity:2,maxQuantity:4,unitPrice:279},{minQuantity:5,maxQuantity:null,unitPrice:263}]};
 await q("update app_configuration set value=$1::jsonb where key='drum_shipping_pricing'",[JSON.stringify(updated)]);
 assert.equal((await priceLines({items:{plastic_drum:5}}))[0].unitPrice,263);
 const app=(await q('select get_app_configuration() data'))[0].data;
 const item=app.catalogue.find(c=>c.id==='plastic_drum');assert.equal(item.priceUK,301);assert.deepEqual(item.priceTiersUK,updated.UK);
 assert.deepEqual((await row(tierBooking)).metadata.invoice,savedTierInvoice);
 assert.equal((await q("select has_function_privilege('anon','private.uk_drum_shipping_unit_price(numeric)','EXECUTE') allowed"))[0].allowed,false);
});
await test('editing an issued invoice after a rate change preserves old charges and payments, pricing only additions at the current tier',async()=>{
 const metadata=(await row(tierBooking)).metadata;
 metadata.invoice.invoiceNumber='LOCKED-TIER-INVOICE';metadata.invoice.payments=[{id:'existing-tier-payment',amount:100,method:'Cash',status:'confirmed'}];
 await q('update shipments set metadata=$2::jsonb where id=$1',[tierBooking,JSON.stringify(metadata)]);
 await edit(tierBooking,{...draft,country:'United Kingdom',sender:{...draft.sender,country:'United Kingdom'},items:{plastic_drum:3,metal_drum:3},sealsRequested:0,deliveryMethod:'self_collection',paymentMethod:'Bank Transfer'});
 const invoice=(await row(tierBooking)).metadata.invoice;
 assert.equal(invoice.items.filter(l=>l.unitPrice===250).reduce((n,l)=>n+l.quantity,0),5);
 assert.equal(invoice.items.filter(l=>l.unitPrice===263).reduce((n,l)=>n+l.quantity,0),1);
 assert.deepEqual(invoice.payments,metadata.invoice.payments);
});
await test('malformed, overlapping and incomplete tier updates are rejected',async()=>{
 for(const UK of [[],[{minQuantity:2,maxQuantity:null,unitPrice:100}],[{minQuantity:1,maxQuantity:4,unitPrice:100},{minQuantity:4,maxQuantity:null,unitPrice:90}],[{minQuantity:1,maxQuantity:5,unitPrice:100}],[{minQuantity:1,maxQuantity:null,unitPrice:'100'}]])
  await assert.rejects(q("update app_configuration set value=$1::jsonb where key='drum_shipping_pricing'",[JSON.stringify({UK})]));
});
console.log(`${passed} customer edit and pricing database checks passed`);await db.close();
