-- Legacy tracking/notification triggers resolve their tables through the caller's path.
-- Public is not client-writable; pg_temp is explicitly last to prevent temp shadowing.
alter function private.collection_group_status(uuid,text,boolean,uuid[]) set search_path=public,pg_temp;
