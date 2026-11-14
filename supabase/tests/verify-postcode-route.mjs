import fs from 'node:fs';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.env.PGLITE_MODULE);
const db = new PGlite();
let passed=0; const test=async(name,fn)=>{await fn();passed++;console.log('PASS',name);};
await db.exec(`create role anon; create role authenticated;
create table app_configuration(key text primary key,value jsonb,active boolean);
create table collection_schedules(id uuid primary key default gen_random_uuid(),route text,country text,areas text[],pickup_on date,deleted_at timestamptz);
create table shipments(id uuid primary key default gen_random_uuid(),metadata jsonb,collection_schedule_id uuid,collection_run_id uuid,collection_period_id uuid);
create function canonical_route_name(p_route text) returns text language sql stable as $$ select route from collection_schedules where upper(replace(route,' ROUTE',''))=upper(replace(p_route,' ROUTE','')) limit 1 $$;
create function is_operations_admin() returns boolean language sql as $$ select coalesce(current_setting('test.admin',true),'false')='true' $$;
insert into app_configuration values('uk_route_coverage','{"routes":[{"route":"NORTHAMPTON ROUTE","prefixes":["NN","LU","MK"]},{"route":"NOTTINGHAM ROUTE","prefixes":["NG","LE"]},{"route":"LONDON ROUTE","prefixes":["N"]},{"route":"SCOTLAND ROUTE","prefixes":["G"]}],"restrictedPrefixes":["EX"]}',true);
insert into collection_schedules(id,route,country,areas) values
('00000000-0000-0000-0000-000000000001','NORTHAMPTON ROUTE','England',ARRAY['Kettering','Bedford']),
('00000000-0000-0000-0000-000000000002','NOTTINGHAM ROUTE','England',ARRAY['Corby','Leicester']),
('00000000-0000-0000-0000-000000000003','DUBLIN CITY','Ireland',ARRAY['Dublin']);
insert into shipments(metadata,collection_schedule_id) values('{"sender":{"country":"England","postalCode":"NN17 1AA","city":"Corby"},"collection":{"route":"NOTTINGHAM ROUTE","date":"October 20th, 2026"}}','00000000-0000-0000-0000-000000000002');
`);
await db.exec(fs.readFileSync('supabase/migrations/20261016074254_postcode_route_consistency.sql','utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261016074400_route_area_array_compatibility.sql','utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261016082858_postcode_only_collection_routes.sql','utf8'));
const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
const north='00000000-0000-0000-0000-000000000001',nott='00000000-0000-0000-0000-000000000002';
const booking=(route='NORTHAMPTON ROUTE',postcode='NN17 1AA')=>({sender:{country:'England',postalCode:postcode,city:'Corby'},collection:{route,date:'October 20th, 2026'}});
await test('known postcode beats conflicting town',async()=>{assert.equal((await q("select (match_collection_schedule('NN17 1AA','Corby','England')).route as route"))[0].route,'NORTHAMPTON ROUTE');});
await test('missing correct schedule does not fall back to another route',async()=>{assert.equal((await q("select (match_collection_schedule('G1 1AA','Corby','England')).id as id"))[0].id,null);});
await test('restrictions override town matches',async()=>{assert.equal((await q("select (match_collection_schedule('EX1 1AA','Corby','England')).id as id"))[0].id,null);});
await test('Ireland does not match its town without postcode coverage',async()=>{assert.equal((await q("select (match_collection_schedule('D01 XY12','Dublin','Ireland')).route as route"))[0].route,null);});
await test('town fragments do not select routes',async()=>{assert.equal((await q("select (match_collection_schedule('ZZ1 1AA','Cor','England')).id as id"))[0].id,null);});
await test('new booking cannot save Nottingham under an NN postcode',async()=>{await assert.rejects(q('insert into shipments(metadata,collection_schedule_id) values($1::jsonb,$2)',[JSON.stringify(booking('NOTTINGHAM ROUTE')),nott]),/belongs to NORTHAMPTON ROUTE/);});
await test('a conflicting route label is rejected even with the correct schedule id',async()=>{await assert.rejects(q('insert into shipments(metadata,collection_schedule_id) values($1::jsonb,$2)',[JSON.stringify(booking('NOTTINGHAM ROUTE')),north]),/belongs to NORTHAMPTON ROUTE/);});
await test('unlinked correct booking is canonicalized without changing its chosen date',async()=>{const row=(await q('insert into shipments(metadata) values($1::jsonb) returning *',[JSON.stringify(booking())]))[0];assert.equal(row.collection_schedule_id,north);assert.equal(row.metadata.collection.route,'NORTHAMPTON ROUTE');assert.equal(row.metadata.collection.date,'October 20th, 2026');});
await test('historical records and harmless edits remain unchanged',async()=>{const old=(await q('select * from shipments where collection_schedule_id=$1',[nott]))[0];await q("update shipments set metadata=metadata||'{\"invoice\":{\"discount\":0}}' where id=$1",[old.id]);const now=(await q('select * from shipments where id=$1',[old.id]))[0];assert.equal(now.collection_schedule_id,nott);assert.deepEqual(now.metadata.collection,old.metadata.collection);});
await test('customers cannot switch to a different route via an update',async()=>{const row=(await q('select * from shipments where collection_schedule_id=$1 limit 1',[north]))[0];await assert.rejects(q('update shipments set collection_schedule_id=$1 where id=$2',[nott,row.id]),/belongs to NORTHAMPTON ROUTE/);});
await test('intentional dispatch overrides on existing bookings are retained',async()=>{await q("select set_config('test.admin','true',false)");const row=(await q('select * from shipments where collection_schedule_id=$1 limit 1',[north]))[0];await q('update shipments set collection_schedule_id=$1 where id=$2',[nott,row.id]);await q("select set_config('test.admin','false',false)");});
await test('restricted postcode insert cannot bypass via missing route',async()=>{await assert.rejects(q('insert into shipments(metadata) values($1::jsonb)',[JSON.stringify(booking('', 'EX1 1AA'))]),/outside our collection routes/);});
await test('unknown and missing postcodes never use an exact town',async()=>{
 for(const postcode of ['ZZ1 1AA','']) assert.equal((await q("select (match_collection_schedule($1,'Corby','England')).route as route",[postcode]))[0].route,null);
});
await test('unknown booking clears a stale route and date while retaining address and finance',async()=>{
 const meta={...booking('NOTTINGHAM ROUTE','ZZ1 1AA'),invoice:{total:280},pricing:{total:280}};meta.sender.address='10 Collection Street';
 const row=(await q('insert into shipments(metadata,collection_schedule_id,collection_run_id,collection_period_id) values($1::jsonb,$2,$2,$2) returning *',[JSON.stringify(meta),nott]))[0];
 assert.equal(row.collection_schedule_id,null);assert.equal(row.collection_run_id,null);assert.equal(row.collection_period_id,null);
 assert.equal(row.metadata.collection.route,null);assert.equal(row.metadata.collection.date,null);assert.equal(row.metadata.collection.routeConfirmationRequired,true);
 assert.deepEqual(row.metadata.sender,meta.sender);assert.deepEqual(row.metadata.invoice,meta.invoice);assert.deepEqual(row.metadata.pricing,meta.pricing);
});
await test('a postcode change to an unmapped area clears the old route',async()=>{
 const row=(await q('insert into shipments(metadata) values($1::jsonb) returning *',[JSON.stringify(booking())]))[0];
 const updated=(await q("update shipments set metadata=jsonb_set(metadata,'{sender,postalCode}','\"ZZ1 1AA\"') where id=$1 returning *",[row.id]))[0];
 assert.equal(updated.collection_schedule_id,null);assert.equal(updated.metadata.collection.route,null);
});
await test('Irish routes use only explicit configured postcode prefixes',async()=>{
 await q("insert into app_configuration values('route_templates',$1::jsonb,true)",[JSON.stringify({ireland:[{route:'DUBLIN CITY',postcodes:['D01']}]})]);
 assert.equal((await q("select (match_collection_schedule('D01 XY12','Cork','Ireland')).route as route"))[0].route,'DUBLIN CITY');
 assert.equal((await q("select (match_collection_schedule('T12 XY12','Dublin','Ireland')).route as route"))[0].route,null);
 const row=(await q('insert into shipments(metadata) values($1::jsonb) returning *',[JSON.stringify({sender:{country:'Ireland',postalCode:'D01 XY12',city:'Cork'},collection:{}})]))[0];
 assert.equal(row.metadata.collection.route,'DUBLIN CITY');
});
await db.exec(fs.readFileSync('supabase/migrations/20261020081410_ireland_city_collection_routes.sql','utf8'));
await q("update app_configuration set value=$1::jsonb where key='route_templates'",[JSON.stringify({ireland:[{route:'DUBLIN CITY',cities:['Dublin','Sandyford'],postcodes:[]},{route:'CORK',cities:['Cork'],postcodes:[]},{route:'BELFAST',cities:['Belfast'],postcodes:[]}]})]);
await q("insert into collection_schedules(route,country,areas) values('CORK','Ireland',ARRAY['Cork']),('BELFAST','Ireland',ARRAY['Belfast'])");
await test('Ireland matches city with no postcode, keeps selected collection date and full pickup address',async()=>{
 const meta={sender:{country:'Ireland',city:' Dublin ',postalCode:'',address:'QA collection street'},collection:{date:'November 4th, 2026'},invoice:{total:120}};
 assert.equal((await q("select (match_collection_schedule('','Dublin','Ireland')).route route"))[0].route,'DUBLIN CITY');
 const r=(await q('insert into shipments(metadata) values($1::jsonb) returning *',[JSON.stringify(meta)]))[0];assert.equal(r.metadata.collection.route,'DUBLIN CITY');assert.equal(r.metadata.collection.date,'November 4th, 2026');assert.deepEqual(r.metadata.sender,meta.sender);assert.deepEqual(r.metadata.invoice,meta.invoice);
});
await test('Irish city wins over a conflicting Eircode, including Belfast without BT',async()=>{
 assert.equal((await q("select (match_collection_schedule('D01 XY12','Cork','Ireland')).route route"))[0].route,'CORK');
 assert.equal((await q("select (match_collection_schedule('','Belfast','Ireland')).route route"))[0].route,'BELFAST');
});
await test('Missing, unknown and partial Irish city cannot infer a route from postcode',async()=>{
 for(const city of ['','Unknown','Dub'])assert.equal((await q("select (match_collection_schedule('D01 XY12',$1,'Ireland')).route route",[city]))[0].route,null);
});
await test('UK continues to use postcode despite conflicting city',async()=>{assert.equal((await q("select (match_collection_schedule('NN17 1AA','Cork','England')).route route"))[0].route,'NORTHAMPTON ROUTE');});
await test('Irish city edits cannot retain a stale route and unknown cities clear old dates',async()=>{
 const row=(await q('insert into shipments(metadata) values($1::jsonb) returning *',[JSON.stringify({sender:{country:'Ireland',city:'Dublin'},collection:{date:'November 4th, 2026'}})]))[0];
 await assert.rejects(q("update shipments set metadata=jsonb_set(metadata,'{sender,city}','\"Cork\"') where id=$1",[row.id]),/city or town belongs to CORK/);
 const unknown=(await q("update shipments set metadata=jsonb_set(metadata,'{sender,city}','\"Unknown\"') where id=$1 returning *",[row.id]))[0];assert.equal(unknown.collection_schedule_id,null);assert.equal(unknown.metadata.collection.date,null);
});
await test('Duplicate city coverage cannot silently pick the first route',async()=>{
 await q("update app_configuration set value=jsonb_set(value,'{ireland}',(value->'ireland')||$1::jsonb) where key='route_templates'",[JSON.stringify([{route:'CORK',cities:['Dublin']}])]);assert.equal((await q("select (match_collection_schedule('','Dublin','Ireland')).route route"))[0].route,null);
});
await db.exec(`create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function public.is_staff_member() returns boolean language sql stable as $$select coalesce(current_setting('test.staff',true),'false')='true'$$;
alter table app_configuration add column audience text default 'public';
update app_configuration set audience='staff' where key='route_templates';
insert into app_configuration values('operations','{"staffOnly":"must remain private"}',true,'staff');
create table catalogue_items(id text,label text,price_uk numeric,price_ie numeric,note text,description text,category text,sort_order int,active boolean);
insert into catalogue_items values('drum','Drum',50,60,null,null,'shipping',1,true);`);
await db.exec(fs.readFileSync('supabase/migrations/20261020082037_public_ireland_city_coverage.sql','utf8'));
await test('Guest configuration includes only Ireland route/city coverage and preserves catalogue',async()=>{
 await db.exec('set role anon');const payload=(await q('select get_app_configuration() p'))[0].p;await db.exec('reset role');
 assert.ok(payload.configuration.route_templates.ireland.length);assert.deepEqual(Object.keys(payload.configuration.route_templates),['ireland']);
 assert.ok(payload.configuration.route_templates.ireland.every(r=>Object.keys(r).sort().join(',')==='cities,route'));
 assert.equal(payload.configuration.operations,undefined);assert.equal(payload.catalogue[0].priceIE,60);
});
await test('Staff configuration keeps existing staff settings and full route templates',async()=>{
 await q("select set_config('test.uid','11111111-1111-4111-8111-111111111111',false),set_config('test.staff','true',false)");
 const payload=(await q('select get_app_configuration() p'))[0].p;assert.equal(payload.configuration.operations.staffOnly,'must remain private');
 await q("select set_config('test.uid','',false),set_config('test.staff','false',false)");
});
console.log(`${passed} postcode database checks passed`);await db.close();
