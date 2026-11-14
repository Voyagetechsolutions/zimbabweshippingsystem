create function private.company_monitoring_overview() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; begin
 if not private.company_is_super_admin() then raise exception 'Super admin access required'; end if;
 select jsonb_build_object(
 'generatedAt',clock_timestamp(),
 'totalChanges',count(*),
 'changes24h',count(*) filter(where occurred_at>=now()-interval '24 hours'),
 'people24h',count(distinct actor_id) filter(where occurred_at>=now()-interval '24 hours' and actor_id is not null),
 'deletions7d',count(*) filter(where occurred_at>=now()-interval '7 days' and (action='DELETE' or ('deleted_at'=any(changed_fields) and after_data->>'deleted_at' is not null))),
 'accessChanges7d',count(*) filter(where occurred_at>=now()-interval '7 days' and (entity_type='super_admin_access' or (entity_type='public.profiles' and changed_fields&&array['role','is_admin','staff_active']))),
 'financialChanges7d',count(*) filter(where occurred_at>=now()-interval '7 days' and (entity_type ~ '^public\.(finance_|payments|driver_invoices|collection_submission_receipts|collection_completion_receipts|collection_invoice_changes|invoice_payment_identifiers)' or (entity_type='public.shipments' and before_data->'metadata'->'invoice' is distinct from after_data->'metadata'->'invoice'))),
 'syncFailures7d',count(*) filter(where occurred_at>=now()-interval '7 days' and entity_type='public.collection_sync_attempts' and after_data->>'state' in ('failed','conflict')),
 'tablesMonitored',(select count(*) from pg_trigger where tgname='company_audit_capture')
 ) into result from public.company_audit_events;
 return result;
end $$;
revoke all on function private.company_monitoring_overview() from public,anon;
grant execute on function private.company_monitoring_overview() to authenticated;
create function public.company_monitoring_overview() returns jsonb language sql security invoker set search_path='' as $$select private.company_monitoring_overview();$$;
revoke all on function public.company_monitoring_overview() from public,anon;
grant execute on function public.company_monitoring_overview() to authenticated;
notify pgrst,'reload schema';
