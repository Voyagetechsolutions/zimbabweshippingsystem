-- Postal codes alone determine automatic collection routes. Never use towns/addresses.
-- Irish prefixes are explicitly configured in route_templates.ireland[].postcodes.
create or replace function public.collection_route_for_postcode(p_postcode text, p_country text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_postcode,''),'[^A-Za-z0-9]','','g'));
  v_irish boolean := lower(coalesce(p_country,'')) like '%ireland%' or lower(trim(p_country)) = 'eire';
  v_templates jsonb; v_outward text; v_route text; v_count integer;
begin
  if not v_irish then return public.postcode_collection_route(p_postcode); end if;
  select value->'ireland' into v_templates from public.app_configuration where key='route_templates' and active;
  v_outward := case when v_code ~ '[0-9][A-Z]{2}$' then left(v_code,length(v_code)-3) else v_code end;
  with prefixes as (
    select r->>'route' as route,upper(regexp_replace(p.prefix,'[^A-Za-z0-9]','','g')) as prefix
    from jsonb_array_elements(coalesce(v_templates,'[]')) r
    cross join lateral jsonb_array_elements_text(coalesce(r->'postcodes','[]')) p(prefix)
  ), hits as (
    select route,length(prefix) as specificity from prefixes where prefix<>'' and (
      (v_code like 'BT%' and ((prefix='BT') or (prefix ~ '^BT[0-9][A-Z0-9]*$' and v_outward ~ ('^'||prefix||'([^0-9]|$)'))))
      or (v_code not like 'BT%' and length(prefix) in (3,7) and left(v_code,length(prefix))=prefix))
  ), best as (select route from hits where specificity=(select max(specificity) from hits))
  select min(route),count(distinct upper(regexp_replace(route,'[^A-Za-z0-9]','','g'))) into v_route,v_count from best;
  if v_count<>1 then return null; end if;
  return v_route;
end $$;
revoke all on function public.collection_route_for_postcode(text,text) from public,anon,authenticated;

-- Keep the existing signature for old clients; p_city is deliberately unused.
create or replace function public.match_collection_schedule(p_postcode text,p_city text,p_country text)
returns public.collection_schedules language plpgsql stable set search_path = public as $$
declare v_route text; v_row public.collection_schedules%rowtype;
  v_irish boolean := lower(coalesce(p_country,'')) like '%ireland%' or lower(trim(p_country)) = 'eire';
begin
  v_route:=public.collection_route_for_postcode(p_postcode,p_country);
  if v_route is null then return null; end if;
  select * into v_row from public.collection_schedules cs where cs.deleted_at is null
    and public.canonical_route_name(v_route)=cs.route
    and (lower(coalesce(cs.country,'')) like '%ireland%')=v_irish
    order by cs.pickup_on nulls last,cs.id limit 1;
  return v_row;
end $$;
revoke all on function public.match_collection_schedule(text,text,text) from public,anon,authenticated;

create or replace function public.enforce_booking_postcode_route()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_sender jsonb; v_old_sender jsonb; v_postcode text; v_country text; v_route text;
  v_schedule public.collection_schedules%rowtype; v_supplied text; v_area text;
begin
  v_sender:=coalesce(new.metadata->'sender',new.metadata->'senderDetails','{}');
  v_postcode:=coalesce(nullif(v_sender->>'postalCode',''),v_sender->>'postcode','');
  v_country:=trim(coalesce(v_sender->>'country',new.metadata->'collection'->>'country',''));

  if tg_op='UPDATE' then
    v_old_sender:=coalesce(old.metadata->'sender',old.metadata->'senderDetails','{}');
    if (v_postcode is not distinct from coalesce(nullif(v_old_sender->>'postalCode',''),v_old_sender->>'postcode',''))
       and v_country is not distinct from trim(coalesce(v_old_sender->>'country',old.metadata->'collection'->>'country',''))
       and new.collection_schedule_id is not distinct from old.collection_schedule_id
       and new.metadata->'collection'->>'route' is not distinct from old.metadata->'collection'->>'route' then return new; end if;
    -- Dispatch may deliberately move an existing stop; this is not a new customer booking.
    if public.is_operations_admin() and v_postcode is not distinct from coalesce(nullif(v_old_sender->>'postalCode',''),v_old_sender->>'postcode','') and v_country is not distinct from trim(coalesce(v_old_sender->>'country',old.metadata->'collection'->>'country','')) then return new; end if;
  end if;
  v_area:=substring(upper(regexp_replace(v_postcode,'[^A-Za-z0-9]','','g')) from '^[A-Z]{1,2}');
  if lower(v_country) not like '%ireland%' and exists(select 1 from public.app_configuration c cross join lateral jsonb_array_elements_text(coalesce(c.value->'restrictedPrefixes','[]')) p(prefix)
    where c.key='uk_route_coverage' and c.active and upper(p.prefix)=v_area) then
    raise exception 'Pickup postcode: this address is outside our collection routes. Contact the team to arrange collection.';
  end if;
  v_route:=public.collection_route_for_postcode(v_postcode,v_country);
  if v_route is null then
    -- Clear stale routing from old clients; keep the complete pickup address intact.
    new.collection_schedule_id:=null;
    new.collection_run_id:=null;
    new.collection_period_id:=null;
    new.metadata:=jsonb_set(coalesce(new.metadata,'{}'),'{collection}',
      (coalesce(new.metadata->'collection','{}') - 'route' - 'scheduleId' - 'date' - 'dateId') ||
      jsonb_build_object('route',null,'scheduleId',null,'date',null,'dateId',null,'routeConfirmationRequired',true),true);
    new.metadata:=new.metadata - 'collectionRoute' - 'collectionDate';
    if jsonb_typeof(new.metadata->'bookingDraft')='object' then
      new.metadata:=jsonb_set(new.metadata,'{bookingDraft}',(new.metadata->'bookingDraft')||jsonb_build_object('route',null,'scheduleId',null,'collectionDate',null,'dateId',null));
    end if;
    return new;
  end if;
  select * into v_schedule from public.collection_schedules cs
    where cs.route=public.canonical_route_name(v_route) and cs.deleted_at is null limit 1;
  if v_schedule.id is null then raise exception 'Pickup postcode: no collection is available on %. Contact the team.',v_route; end if;
  v_supplied:=public.canonical_route_name(new.metadata->'collection'->>'route');
  if (new.collection_schedule_id is not null and new.collection_schedule_id<>v_schedule.id)
     or (v_supplied is not null and v_supplied<>v_schedule.route) then
    raise exception 'Collection route: this postcode belongs to %. Please choose a collection date on that route.',v_schedule.route;
  end if;
  new.collection_schedule_id:=v_schedule.id;
  new.metadata:=jsonb_set(coalesce(new.metadata,'{}'),'{collection}',coalesce(new.metadata->'collection','{}')||jsonb_build_object('route',v_schedule.route,'scheduleId',v_schedule.id,'routeConfirmationRequired',false),true);
  return new;
end $$;
revoke all on function public.enforce_booking_postcode_route() from public,anon,authenticated;
notify pgrst,'reload schema';
