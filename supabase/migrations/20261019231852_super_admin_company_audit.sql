-- Company audit authority is separate from editable staff role labels.
create schema if not exists private;
create table private.company_super_admins (
 user_id uuid primary key references public.profiles(id) on delete restrict,
 granted_at timestamptz not null default now(), granted_by uuid,
 reason text not null check(length(trim(reason)) >= 8)
);
alter table private.company_super_admins enable row level security;
revoke all on private.company_super_admins from public, anon, authenticated;

create function private.company_is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists (
 select 1 from private.company_super_admins s join public.profiles p on p.id=s.user_id
 where s.user_id=auth.uid() and coalesce(p.staff_active,true) and p.is_admin=true);
$$;
revoke all on function private.company_is_super_admin() from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.company_is_super_admin() to authenticated;
create function public.is_super_admin() returns boolean language sql stable security invoker
set search_path = '' as $$ select private.company_is_super_admin(); $$;
revoke all on function public.is_super_admin() from public,anon;
grant execute on function public.is_super_admin() to authenticated;

create table public.company_audit_events (
 id uuid primary key default gen_random_uuid(), occurred_at timestamptz not null default clock_timestamp(),
 actor_id uuid, actor_name text, actor_role text, actor_kind text not null,
 action text not null, entity_type text not null, entity_id text,
 changed_fields text[] not null default '{}', before_data jsonb, after_data jsonb,
 transaction_id bigint not null default txid_current()
);
create index company_audit_time_idx on public.company_audit_events(occurred_at desc,id desc);
create index company_audit_actor_time_idx on public.company_audit_events(actor_id,occurred_at desc);
create index company_audit_entity_time_idx on public.company_audit_events(entity_type,occurred_at desc);
alter table public.company_audit_events enable row level security;
revoke all on public.company_audit_events from public,anon,authenticated;
grant select on public.company_audit_events to authenticated;
create policy "Super admins read company audit" on public.company_audit_events
for select to authenticated using ((select private.company_is_super_admin()));

-- Recursively redact credentials, signed links and binary content before storage/display.
create function private.company_audit_redact(v jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare result jsonb; k text; x jsonb;
begin
 if v is null then return null; end if;
 if jsonb_typeof(v)='object' then
   result := '{}';
   -- Key/value settings need special treatment: secrets may be in a generic value field.
   if coalesce(v->>'key',v->>'name',v->>'setting_key','') ~* '(password|secret|token|api.?key|credential|private.?key|authorization)' then
     return jsonb_build_object('key',coalesce(v->>'key',v->>'name',v->>'setting_key'),'value','[REDACTED]');
   end if;
   for k,x in select * from jsonb_each(v) loop
     result := result || jsonb_build_object(k,case when k ~* '(password|secret|token|api.?key|credential|private.?key|authorization|cookie|signature|base64)' then '"[REDACTED]"'::jsonb else private.company_audit_redact(x) end);
   end loop;
   return result;
 elsif jsonb_typeof(v)='array' then
   select coalesce(jsonb_agg(private.company_audit_redact(value)),'[]') into result from jsonb_array_elements(v); return result;
 elsif jsonb_typeof(v)='string' and (length(v#>>'{}') > 16000 or (v#>>'{}') ~* '(data:image/|[?&](token|signature|x-amz-signature)=|eyJ[A-Za-z0-9_-]+\.eyJ)') then
   return '"[REDACTED CONTENT]"'::jsonb;
 end if;
 return v;
end; $$;
revoke all on function private.company_audit_redact(jsonb) from public,anon,authenticated;

create function private.company_audit_capture() returns trigger
language plpgsql security definer set search_path = '' as $$
declare b jsonb; a jsonb; fields text[]; who uuid := auth.uid(); nm text; rl text;
begin
 if tg_op <> 'INSERT' then b:=to_jsonb(old); end if;
 if tg_op <> 'DELETE' then a:=to_jsonb(new); end if;
 if b is not distinct from a then return null; end if;
 select array_agg(k order by k) into fields from (
 select key k from jsonb_each(coalesce(b,'{}')) union select key from jsonb_each(coalesce(a,'{}'))
 ) keys where b->k is distinct from a->k;
 select p.full_name,p.role into nm,rl from public.profiles p where p.id=who;
 insert into public.company_audit_events(actor_id,actor_name,actor_role,actor_kind,action,entity_type,entity_id,changed_fields,before_data,after_data)
 values(who,nm,rl,case when who is not null then 'authenticated_user' when session_user in ('postgres','supabase_admin') then 'database_or_service' else 'anonymous_or_service' end,
 tg_op,tg_table_schema||'.'||tg_table_name,coalesce(a->>'id',b->>'id',a->>'shipment_id',b->>'shipment_id',a->>'user_id',b->>'user_id'),
 coalesce(fields,'{}'),private.company_audit_redact(b),private.company_audit_redact(a));
 return null;
end; $$;
revoke all on function private.company_audit_capture() from public,anon,authenticated;

create function private.company_audit_immutable() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Company audit records are append-only'; end; $$;
revoke all on function private.company_audit_immutable() from public,anon,authenticated;
create trigger company_audit_immutable before update or delete on public.company_audit_events
for each row execute function private.company_audit_immutable();
create trigger company_audit_no_truncate before truncate on public.company_audit_events
for each statement execute function private.company_audit_immutable();

-- Every existing application table: server-side capture works with older clients too.
do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='public' and tablename not in ('company_audit_events','audit_logs') loop
   execute format('create trigger company_audit_capture after insert or update or delete on public.%I for each row execute function private.company_audit_capture()',t.tablename);
 end loop;
end $$;

create function private.company_protect_super_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 if tg_op='INSERT' then
   if auth.uid() is not null and not public.is_full_admin() and (coalesce(new.is_admin,false) or lower(coalesce(new.role,'customer')) not in ('customer','')) then
     raise exception 'Staff access must be assigned by an administrator';
   end if;
 elsif exists(select 1 from private.company_super_admins where user_id=old.id) then
   if tg_op='DELETE' then raise exception 'Revoke super admin access before deleting this account'; end if;
   if new.is_admin is distinct from true or new.staff_active is distinct from old.staff_active or new.role is distinct from old.role then
     raise exception 'Revoke super admin access before changing this account role or active status';
   end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end; $$;
revoke all on function private.company_protect_super_profile() from public,anon,authenticated;
create trigger zz_company_protect_super_profile before insert or update or delete on public.profiles
for each row execute function private.company_protect_super_profile();

create function private.company_set_super_admin(p_user_id uuid,p_enabled boolean,p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
 -- Serialize grant/revoke and prevent removal of the final active super admin.
 perform pg_advisory_xact_lock(70712026);
 if not private.company_is_super_admin() then raise exception 'Super admin access required'; end if;
 if p_user_id is null or p_enabled is null or length(trim(coalesce(p_reason,'')))<8 then raise exception 'Choose an account and enter a clear reason'; end if;
 if not exists(select 1 from public.profiles where id=p_user_id and coalesce(staff_active,true)) then raise exception 'An active existing account is required'; end if;
 if p_enabled then
   update public.profiles set is_admin=true,role='admin' where id=p_user_id;
   insert into private.company_super_admins(user_id,granted_by,reason) values(p_user_id,auth.uid(),trim(p_reason)) on conflict(user_id) do nothing;
 else
   if exists(select 1 from private.company_super_admins where user_id=p_user_id)
      and (select count(*) from private.company_super_admins s join public.profiles p on p.id=s.user_id where coalesce(p.staff_active,true) and p.is_admin)=1 then
     raise exception 'The last active super admin cannot be removed';
   end if;
   delete from private.company_super_admins where user_id=p_user_id;
 end if;
 insert into public.company_audit_events(actor_id,actor_name,actor_role,actor_kind,action,entity_type,entity_id,after_data)
 select auth.uid(),p.full_name,p.role,'authenticated_user',case when p_enabled then 'GRANT_SUPER_ADMIN' else 'REVOKE_SUPER_ADMIN' end,'super_admin_access',p_user_id::text,jsonb_build_object('reason',trim(p_reason),'enabled',p_enabled) from public.profiles p where p.id=auth.uid();
end; $$;
revoke all on function private.company_set_super_admin(uuid,boolean,text) from public,anon;
grant execute on function private.company_set_super_admin(uuid,boolean,text) to authenticated;
create function public.set_super_admin_access(p_user_id uuid,p_enabled boolean,p_reason text) returns void
language sql security invoker set search_path = '' as $$ select private.company_set_super_admin(p_user_id,p_enabled,p_reason); $$;
revoke all on function public.set_super_admin_access(uuid,boolean,text) from public,anon;
grant execute on function public.set_super_admin_access(uuid,boolean,text) to authenticated;

create function private.company_audit_accounts() returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb; begin
 if not private.company_is_super_admin() then raise exception 'Super admin access required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'email',p.email,'role',p.role,'active',p.staff_active,'super_admin',s.user_id is not null) order by p.full_name),'[]') into result
 from public.profiles p left join private.company_super_admins s on s.user_id=p.id;
 return result;
end; $$;
revoke all on function private.company_audit_accounts() from public,anon;
grant execute on function private.company_audit_accounts() to authenticated;
create function public.company_audit_accounts() returns jsonb language sql security invoker set search_path = '' as $$ select private.company_audit_accounts(); $$;
revoke all on function public.company_audit_accounts() from public,anon;
grant execute on function public.company_audit_accounts() to authenticated;

create function private.company_record_audit_access(p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not private.company_is_super_admin() then raise exception 'Super admin access required'; end if;
 if p_action not in ('AUDIT_VIEW','AUDIT_EXPORT') or p_action is null then raise exception 'Unsupported audit access action'; end if;
 insert into public.company_audit_events(actor_id,actor_name,actor_role,actor_kind,action,entity_type)
 select auth.uid(),p.full_name,p.role,'authenticated_user',p_action,'company_audit' from public.profiles p where p.id=auth.uid();
end; $$;
revoke all on function private.company_record_audit_access(text) from public,anon;
grant execute on function private.company_record_audit_access(text) to authenticated;
create function public.record_company_audit_access(p_action text) returns void language sql security invoker set search_path = '' as $$ select private.company_record_audit_access(p_action); $$;
revoke all on function public.record_company_audit_access(text) from public,anon;
grant execute on function public.record_company_audit_access(text) to authenticated;

create function private.company_activity(p_from timestamptz,p_to timestamptz,p_actor text,p_entity text,p_action text,p_source text,p_search text,p_limit int,p_offset int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb; begin
 if not private.company_is_super_admin() then raise exception 'Super admin access required'; end if;
 if p_from is not null and p_to is not null and p_from>=p_to then raise exception 'End date must be after start date'; end if;
 perform private.company_record_audit_access('AUDIT_VIEW');
 with events as (
 select e.id::text,e.occurred_at,e.actor_id::text,e.actor_name,e.actor_role,e.actor_kind,e.action,e.entity_type,e.entity_id,e.changed_fields,e.before_data,e.after_data,'database'::text source,e.transaction_id::text transaction_id
 from public.company_audit_events e
 union all
 select l.id::text,l.created_at,l.user_id::text,p.full_name,p.role,'legacy_record',l.action,l.entity_type,l.entity_id::text,'{}'::text[],null::jsonb,private.company_audit_redact(l.details),'legacy',null::text
 from public.audit_logs l left join public.profiles p on p.id=l.user_id
 union all
 select a.id::text,a.created_at,a.payload->>'actor_id',coalesce(a.payload->>'actor_name',a.payload->>'actor_username'),null::text,'auth_service',a.payload->>'action','authentication',null::text,'{}'::text[],null::jsonb,
 private.company_audit_redact(a.payload::jsonb),'authentication',null::text from auth.audit_log_entries a
 ), filtered as (
 select * from events e where (p_from is null or e.occurred_at>=p_from) and (p_to is null or e.occurred_at<p_to)
 and (coalesce(p_actor,'')='' or e.actor_id=p_actor) and (coalesce(p_entity,'')='' or e.entity_type=p_entity)
 and (coalesce(p_action,'')='' or e.action=p_action) and (coalesce(p_source,'')='' or e.source=p_source)
 and (coalesce(p_search,'')='' or concat_ws(' ',e.actor_name,e.actor_id,e.action,e.entity_type,e.entity_id,e.after_data::text,e.before_data::text) ilike '%'||left(p_search,200)||'%')
 ), page as (select * from filtered order by occurred_at desc,id desc limit least(greatest(coalesce(p_limit,50),1),200) offset least(greatest(coalesce(p_offset,0),0),100000))
 select jsonb_build_object('total',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(to_jsonb(page) order by occurred_at desc,id desc) from page),'[]'),
 'capture_started_at',(select min(occurred_at) from public.company_audit_events),
 'tables',(select jsonb_agg(c.relname order by c.relname) from pg_trigger t join pg_class c on c.oid=t.tgrelid where t.tgname='company_audit_capture')) into result;
 return result;
end; $$;
revoke all on function private.company_activity(timestamptz,timestamptz,text,text,text,text,text,int,int) from public,anon;
grant execute on function private.company_activity(timestamptz,timestamptz,text,text,text,text,text,int,int) to authenticated;
create function public.company_activity(p_from timestamptz default null,p_to timestamptz default null,p_actor text default null,p_entity text default null,p_action text default null,p_source text default null,p_search text default null,p_limit int default 50,p_offset int default 0) returns jsonb
language sql security invoker set search_path = '' as $$ select private.company_activity(p_from,p_to,p_actor,p_entity,p_action,p_source,p_search,p_limit,p_offset); $$;
revoke all on function public.company_activity(timestamptz,timestamptz,text,text,text,text,text,int,int) from public,anon;
grant execute on function public.company_activity(timestamptz,timestamptz,text,text,text,text,text,int,int) to authenticated;

insert into public.company_audit_events(actor_kind,action,entity_type,after_data) values('database_or_service','AUDIT_ACTIVATED','system',jsonb_build_object('coverage','Existing public application table changes and retained authentication/legacy history. No historical reconstruction or page-read tracking.'));
notify pgrst,'reload schema';
