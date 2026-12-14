-- Use the same database ownership rules for the website country selector and regional logins.
create function private.admin_country_shipments(p_country text)
returns setof public.shipments language plpgsql stable security definer set search_path='' as $$
declare
  v_role text := private.admin_workspace_region();
  v_region text := private.collection_business_region(p_country);
begin
  if v_role is null or v_region is null or (v_role<>'Company' and v_role<>v_region) then
    raise exception 'This region is unavailable to your account' using errcode='42501';
  end if;
  return query select s.* from public.shipments s
    where s.deleted_at is null and private.shipment_workspace_region(s)=v_region;
end;
$$;
create function public.admin_country_shipments(p_country text)
returns setof public.shipments language sql stable security invoker set search_path='' as $$
  select * from private.admin_country_shipments(p_country);
$$;
revoke all on function private.admin_country_shipments(text),public.admin_country_shipments(text) from public,anon;
grant execute on function private.admin_country_shipments(text),public.admin_country_shipments(text) to authenticated;
notify pgrst, 'reload schema';
