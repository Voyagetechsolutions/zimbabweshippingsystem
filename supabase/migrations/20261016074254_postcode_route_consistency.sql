-- One postcode map for all booking clients. Town labels cannot override a known UK prefix.
create or replace function public.postcode_collection_route(p_postcode text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_postcode,''),'[^A-Za-z0-9]','','g'));
  v_area text; v_outward text; v_config jsonb; v_route text; v_count integer;
begin
  v_area := substring(v_code from '^[A-Z]{1,2}');
  if v_area is null then return null; end if;
  v_outward := case when v_code ~ '[0-9][A-Z]{2}$' then left(v_code,length(v_code)-3) else v_code end;
  select value into v_config from public.app_configuration where key='uk_route_coverage' and active;
  if exists(select 1 from jsonb_array_elements_text(coalesce(v_config->'restrictedPrefixes','[]')) x(prefix)
    where upper(x.prefix)=v_area) then return null; end if;
  with hits as (
    select r->>'route' as route, length(prefix) as specificity
    from jsonb_array_elements(coalesce(v_config->'routes','[]')) r
    cross join lateral jsonb_array_elements_text(coalesce(r->'prefixes','[]')) p(prefix)
    where (upper(prefix) ~ '^[A-Z]+$' and upper(prefix)=v_area)
       or (upper(prefix) ~ '^[A-Z]{1,2}[0-9][A-Z0-9]*$' and v_outward ~ ('^'||upper(prefix)||'([^0-9]|$)'))
  ), best as (select route from hits where specificity=(select max(specificity) from hits))
  select min(route),count(distinct route) into v_route,v_count from best;
  if v_count>1 then raise exception 'Postcode route configuration needs staff review'; end if;
  return v_route;
end $$;
revoke all on function public.postcode_collection_route(text) from public,anon,authenticated;

create or replace function public.match_collection_schedule(p_postcode text,p_city text,p_country text)
returns public.collection_schedules language plpgsql stable set search_path = public as $$
declare v_route text; v_row public.collection_schedules%rowtype;
  v_ireland boolean := lower(coalesce(p_country,'')) like '%ireland%';
  v_town text := upper(regexp_replace(coalesce(p_city,''),'[^A-Za-z0-9]','','g'));
begin
  if not v_ireland then
    v_route:=public.postcode_collection_route(p_postcode);
    if v_route is not null then
      select * into v_row from public.collection_schedules cs where cs.deleted_at is null
        and public.canonical_route_name(v_route)=cs.route
        and lower(coalesce(cs.country,'')) not like '%ireland%' limit 1;
      return v_row; -- Do not fall back to a different town route if this route is unpublished.
    end if;
    if exists(select 1 from public.app_configuration c cross join lateral jsonb_array_elements_text(coalesce(c.value->'restrictedPrefixes','[]')) p(prefix)
      where c.key='uk_route_coverage' and c.active and upper(p.prefix)=substring(upper(regexp_replace(coalesce(p_postcode,''),'[^A-Za-z0-9]','','g')) from '^[A-Z]{1,2}')) then return null; end if;
  end if;
  if length(v_town)<3 then return null; end if;
  -- Exact individual town/route names only: no concatenated JSON substring matches.
  select * into v_row from public.collection_schedules cs where cs.deleted_at is null
    and (lower(coalesce(cs.country,'')) like '%ireland%')=v_ireland
    and (upper(regexp_replace(cs.route,'[^A-Za-z0-9]','','g')) in (v_town,v_town||'ROUTE')
      or exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof(cs.areas::jsonb)='array' then cs.areas::jsonb else '[]'::jsonb end) a(town)
        where upper(regexp_replace(a.town,'[^A-Za-z0-9]','','g'))=v_town))
    order by cs.pickup_on nulls last,cs.id limit 1;
  return v_row;
end $$;
revoke all on function public.match_collection_schedule(text,text,text) from public,anon,authenticated;

-- A trigger covers website, app, legacy clients and manual direct inserts alike.
-- No historical route/date or driver assignment is rewritten by this migration.
create or replace function public.enforce_booking_postcode_route()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_sender jsonb; v_old_sender jsonb; v_postcode text; v_country text; v_route text;
  v_schedule public.collection_schedules%rowtype; v_supplied text; v_area text;
begin
  v_sender:=coalesce(new.metadata->'sender',new.metadata->'senderDetails','{}');
  v_postcode:=coalesce(nullif(v_sender->>'postalCode',''),v_sender->>'postcode','');
  v_country:=trim(coalesce(v_sender->>'country',new.metadata->'collection'->>'country',''));
  if lower(v_country) like '%ireland%' or lower(v_country) not in ('','uk','united kingdom','england','great britain','wales','scotland') then return new; end if;
  if tg_op='UPDATE' then
    v_old_sender:=coalesce(old.metadata->'sender',old.metadata->'senderDetails','{}');
    if (v_postcode is not distinct from coalesce(nullif(v_old_sender->>'postalCode',''),v_old_sender->>'postcode',''))
       and v_country is not distinct from trim(coalesce(v_old_sender->>'country',old.metadata->'collection'->>'country',''))
       and new.collection_schedule_id is not distinct from old.collection_schedule_id
       and new.metadata->'collection'->>'route' is not distinct from old.metadata->'collection'->>'route' then return new; end if;
    -- Dispatch may deliberately move an existing stop; this is not a new customer booking.
    if public.is_operations_admin() then return new; end if;
  end if;
  v_area:=substring(upper(regexp_replace(v_postcode,'[^A-Za-z0-9]','','g')) from '^[A-Z]{1,2}');
  if exists(select 1 from public.app_configuration c cross join lateral jsonb_array_elements_text(coalesce(c.value->'restrictedPrefixes','[]')) p(prefix)
    where c.key='uk_route_coverage' and c.active and upper(p.prefix)=v_area) then
    raise exception 'Pickup postcode: this address is outside our collection routes. Contact the team to arrange collection.';
  end if;
  v_route:=public.postcode_collection_route(v_postcode);
  if v_route is null then return new; end if;
  select * into v_schedule from public.collection_schedules cs
    where cs.route=public.canonical_route_name(v_route) and cs.deleted_at is null limit 1;
  if v_schedule.id is null then raise exception 'Pickup postcode: no collection is available on %. Contact the team.',v_route; end if;
  v_supplied:=public.canonical_route_name(new.metadata->'collection'->>'route');
  if (new.collection_schedule_id is not null and new.collection_schedule_id<>v_schedule.id)
     or (v_supplied is not null and v_supplied<>v_schedule.route) then
    raise exception 'Collection route: this postcode belongs to %. Please choose a collection date on that route.',v_schedule.route;
  end if;
  new.collection_schedule_id:=v_schedule.id;
  new.metadata:=jsonb_set(coalesce(new.metadata,'{}'),'{collection}',coalesce(new.metadata->'collection','{}')||jsonb_build_object('route',v_schedule.route,'scheduleId',v_schedule.id),true);
  return new;
end $$;
revoke all on function public.enforce_booking_postcode_route() from public,anon,authenticated;
drop trigger if exists aa_booking_postcode_route on public.shipments;
create trigger aa_booking_postcode_route before insert or update of metadata,collection_schedule_id on public.shipments
  for each row execute function public.enforce_booking_postcode_route();
notify pgrst,'reload schema';
