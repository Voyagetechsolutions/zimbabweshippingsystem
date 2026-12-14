-- Recovery evidence is accessible only through checked, audited RPCs.
create policy recovery_evidence_no_direct_access on private.collection_recovery_approvals for all to authenticated using (false) with check (false);
