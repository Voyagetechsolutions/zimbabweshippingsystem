create function private.collection_group_status(p_run_id uuid,p_status text,p_apply boolean default false,p_expected_ids uuid[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_ids uuid[]; v_total integer; v_changed integer:=0; v_route text;
begin
 if auth.uid() is null or not public.is_operations_admin() or not exists(select 1 from public.profiles where id=auth.uid() and staff_active is distinct from false) then
  raise exception 'Operations admin access required' using errcode='42501';
 end if;
 if p_status not in ('At Warehouse','In Transit','Arrived in Zimbabwe') or p_status is null then raise exception 'Choose a supported group status'; end if;
 select route into v_route from public.collection_runs where id=p_run_id for update;
 if not found then raise exception 'Collection group not found'; end if;
 perform 1 from public.shipments where collection_run_id=p_run_id and deleted_at is null order by id for update;
 select count(*),coalesce(array_agg(id order by id) filter(where
  case p_status
   when 'At Warehouse' then lower(btrim(coalesce(status,'')))='collected' or
    (lower(btrim(coalesce(status,''))) in ('pending','confirmed','booking confirmed') and
      (collected_at is not null or lower(coalesce(collection_status,''))='collected' or lower(coalesce(driver_status,''))='collected'))
   when 'In Transit' then lower(btrim(coalesce(status,'')))='at warehouse'
   when 'Arrived in Zimbabwe' then lower(btrim(coalesce(status,'')))='in transit'
   else false end),'{}'::uuid[])
 into v_total,v_ids from public.shipments where collection_run_id=p_run_id and deleted_at is null;
 if p_apply then
  if p_expected_ids is null or v_ids is distinct from array(select distinct x from unnest(p_expected_ids) x order by x) then
   raise exception 'The group changed. Preview it again before updating.' using errcode='40001';
  end if;
  update public.shipments set status=p_status,updated_at=now() where id=any(v_ids);
  get diagnostics v_changed=row_count;
  if v_changed>0 then
   insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
   values(auth.uid(),'COLLECTION_GROUP_STATUS','COLLECTION_RUN',p_run_id,jsonb_build_object('route',v_route,'status',p_status,'changed',v_changed,'shipment_ids',v_ids));
  end if;
 end if;
 return jsonb_build_object('route',v_route,'status',p_status,'eligible',cardinality(v_ids),'skipped',v_total-cardinality(v_ids),'ids',v_ids,'changed',v_changed);
end $$;
revoke all on function private.collection_group_status(uuid,text,boolean,uuid[]) from public,anon;
grant execute on function private.collection_group_status(uuid,text,boolean,uuid[]) to authenticated;
create function public.collection_group_status(p_run_id uuid,p_status text,p_apply boolean default false,p_expected_ids uuid[] default null)
returns jsonb language sql security invoker set search_path='' as $$select private.collection_group_status(p_run_id,p_status,p_apply,p_expected_ids);$$;
revoke all on function public.collection_group_status(uuid,text,boolean,uuid[]) from public,anon;
grant execute on function public.collection_group_status(uuid,text,boolean,uuid[]) to authenticated;
notify pgrst,'reload schema';
