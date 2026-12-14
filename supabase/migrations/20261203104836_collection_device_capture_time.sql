-- Device-reported physical collection time is distinct from authoritative server receipt time.
-- Legacy completion receipts remain unchanged (NULL device time).
alter table public.collection_completion_receipts add column device_collected_at timestamptz;
create or replace function private.capture_collection_device_time() returns trigger language plpgsql security definer set search_path='' as $$
declare reported text;
begin
 select request_payload->>'deviceCollectedAt' into reported from public.collection_submission_receipts where id=new.financial_receipt_id;
 if length(reported)<=64 and reported ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then
  begin new.device_collected_at:=reported::timestamptz;
  exception when invalid_datetime_format or datetime_field_overflow then new.device_collected_at:=null;
  end;
 end if;
 return new;
end $$;
revoke all on function private.capture_collection_device_time() from public,anon,authenticated;
create trigger capture_collection_device_time before insert on public.collection_completion_receipts for each row execute function private.capture_collection_device_time();
