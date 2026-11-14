-- Convert PostgreSQL arrays with to_jsonb; the live areas column is text[].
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
      or exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof(to_jsonb(cs.areas))='array' then to_jsonb(cs.areas) else '[]'::jsonb end) a(town)
        where upper(regexp_replace(a.town,'[^A-Za-z0-9]','','g'))=v_town))
    order by cs.pickup_on nulls last,cs.id limit 1;
  return v_row;
end $$;
revoke all on function public.match_collection_schedule(text,text,text) from public,anon,authenticated;
