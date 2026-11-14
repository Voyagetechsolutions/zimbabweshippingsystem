-- Guest booking is created by the existing validated booking RPC. Tracking
-- remains available through get_shipment_tracking_info, never raw guest rows.
drop policy if exists "Allow guest shipment view" on public.shipments;
drop policy if exists "Admins can view all shipments" on public.shipments;
create policy "Full admins read shipments" on public.shipments
for select to authenticated using ((select public.is_full_admin()));
-- Existing owner, linked-customer, assigned-driver, operations and finance
-- policies remain in place; insert/update policies are not broadened.
insert into public.company_audit_events(actor_kind,action,entity_type,after_data)
values('database_or_service','SECURITY_POLICY_UPDATE','shipments_read_permissions',jsonb_build_object('change','Removed unrestricted guest-row reads; retained owner/linked customer/staff access and limited public tracking RPC.'));
notify pgrst,'reload schema';
