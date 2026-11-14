begin;
-- Admins may use the existing Driver dashboard for runs assigned to themselves.
alter policy "Drivers upload proof photos" on storage.objects with check(
 bucket_id='driver-proofs' and split_part(name,'/',1)=auth.uid()::text
 and exists(select 1 from public.profiles where id=auth.uid() and staff_active and (is_admin or lower(role)='driver'))
 and exists(select 1 from public.driver_run_stops s join public.driver_runs r on r.id=s.run_id where r.driver_id=auth.uid() and s.shipment_id::text=split_part(name,'/',2) and split_part(name,'/',3) like s.id::text||'-%')
);
create or replace function public.register_driver_proof(p_id uuid,p_stop_id uuid,p_shipment_id uuid,p_proof_type text,p_storage_path text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_row driver_proofs%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and staff_active and (is_admin or lower(role)='driver')) or not exists(select 1 from driver_run_stops s join driver_runs r on r.id=s.run_id where s.id=p_stop_id and s.shipment_id=p_shipment_id and r.driver_id=auth.uid()) then raise exception 'Assigned driver access required' using errcode='42501'; end if;
 if split_part(p_storage_path,'/',1)<>auth.uid()::text or split_part(p_storage_path,'/',2)<>p_shipment_id::text or split_part(p_storage_path,'/',3) not like p_stop_id::text||'-%' then raise exception 'Invalid proof location'; end if;
 if not exists(select 1 from storage.objects where bucket_id='driver-proofs' and name=p_storage_path) then raise exception 'Upload the photograph before saving its reference'; end if;
 insert into driver_proofs(id,shipment_id,stop_id,driver_id,proof_type,storage_path) values(p_id,p_shipment_id,p_stop_id,auth.uid(),p_proof_type,p_storage_path) on conflict(id) do nothing;
 select * into v_row from driver_proofs where id=p_id;
 if v_row.driver_id is distinct from auth.uid() or v_row.shipment_id is distinct from p_shipment_id or v_row.stop_id is distinct from p_stop_id or v_row.storage_path is distinct from p_storage_path or v_row.proof_type is distinct from p_proof_type then raise exception 'Proof identifier already used'; end if;
 return to_jsonb(v_row);
end $$;
revoke all on function public.register_driver_proof(uuid,uuid,uuid,text,text) from public,anon;
grant execute on function public.register_driver_proof(uuid,uuid,uuid,text,text) to authenticated;
commit;
