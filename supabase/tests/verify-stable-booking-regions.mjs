// Runs in the isolated regional_qa fixture database. All changes roll back.
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
const migration=fs.readFileSync('supabase/migrations/20261126135354_stable_booking_regions_and_collection_receipts.sql','utf8');
const sql=`begin;
insert into shipments(id,metadata) values
 ('11111111-1111-4111-8111-111111111111','{"sender":{"country":"England"}}'),
 ('22222222-2222-4222-8222-222222222222','{"sender":{"country":"Ireland"}}');
${migration.slice(0,migration.indexOf('-- The receipt'))}
do $$ begin
 if (select private.shipment_workspace_region(s) from shipments s where id='11111111-1111-4111-8111-111111111111') is distinct from 'UK' then raise exception 'Existing UK backfill failed';end if;
 if (select private.shipment_workspace_region(s) from shipments s where id='22222222-2222-4222-8222-222222222222') is distinct from 'Ireland' then raise exception 'Existing Irish backfill failed';end if;
end $$;
update shipments set metadata='{"sender":{"country":"Ireland","city":"Dublin","postcode":"D01"},"bookingDraft":{"country":"Ireland"}}' where id='11111111-1111-4111-8111-111111111111';
update shipments set metadata='{"sender":{"country":"England","city":"London","postcode":"SW1A"}}' where id='22222222-2222-4222-8222-222222222222';
insert into collection_schedules(id,country,route) values('55555555-5555-4555-8555-555555555555','Ireland','Test route');
update shipments set collection_schedule_id='55555555-5555-4555-8555-555555555555' where id='11111111-1111-4111-8111-111111111111';
do $$ begin
 if (select private.shipment_workspace_region(s) from shipments s where id='11111111-1111-4111-8111-111111111111') is distinct from 'UK' then raise exception 'Address moved UK booking';end if;
 if (select private.shipment_workspace_region(s) from shipments s where id='22222222-2222-4222-8222-222222222222') is distinct from 'Ireland' then raise exception 'Address moved Irish booking';end if;
end $$;
create function qa_later_booking_trigger() returns trigger language plpgsql as $$begin
 if new.metadata->'sender'->>'country'='Ireland' and private.shipment_workspace_region(new) is distinct from 'Ireland' then raise exception 'Later booking trigger cannot see region assignment';end if;
 return new;end $$;
create trigger zzz_qa_later_booking_trigger after insert on shipments for each row execute function qa_later_booking_trigger();
insert into shipments(id,metadata) values
 ('33333333-3333-4333-8333-333333333333','{"sender":{"country":"Ireland"}}'),
 ('44444444-4444-4444-8444-444444444444','{}');
do $$ begin
 if (select private.shipment_workspace_region(s) from shipments s where id='33333333-3333-4333-8333-333333333333') is distinct from 'Ireland' then raise exception 'New booking assignment failed';end if;
 if (select private.shipment_workspace_region(s) from shipments s where id='44444444-4444-4444-8444-444444444444') is not null then raise exception 'Unknown booking was guessed';end if;
end $$;
-- Existing company-admin reassignment mechanism remains authoritative.
insert into profiles(id,role,is_admin,staff_active) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','customer',false,true),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','customer',false,true);
insert into private.regional_admin_accounts values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','UK'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Ireland');
select set_config('app.qa_uid','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
set local role authenticated;
do $$ begin
 if (select count(*) from shipments)<>1 then raise exception 'UK RLS exposed another region after address edit';end if;
 if not exists(select 1 from shipments where id='11111111-1111-4111-8111-111111111111') then raise exception 'UK booking disappeared after address edit';end if;
end $$;
reset role;
select set_config('app.qa_uid','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
set local role authenticated;
do $$ begin
 if (select count(*) from shipments)<>2 then raise exception 'Ireland RLS exposed another region after address edit';end if;
 if exists(select 1 from shipments where id='11111111-1111-4111-8111-111111111111') then raise exception 'Ireland sees the UK booking';end if;
end $$;
reset role;
update private.regional_record_assignments set region='Ireland' where kind='booking' and record_id='11111111-1111-4111-8111-111111111111';
do $$ begin
 if (select private.shipment_workspace_region(s) from shipments s where id='11111111-1111-4111-8111-111111111111') is distinct from 'Ireland' then raise exception 'Explicit office transfer failed';end if;
 if has_table_privilege('authenticated','private.regional_record_assignments','INSERT,UPDATE,DELETE') then raise exception 'Ordinary accounts can move regions';end if;
end $$;
rollback;`;
const run=spawnSync(process.env.PSQL||'C:/Program Files/PostgreSQL/17/bin/psql.exe',['-h','127.0.0.1','-p','55436','-U','postgres','-d','regional_qa','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8'});
if(run.status!==0){console.error(run.stderr,run.stdout);process.exit(1);}
console.log('PASS existing UK/Ireland assignments, edits in both directions, new booking assignment, unknown-region review, explicit transfer, and protected ownership writes');
