import { useEffect, useState } from 'react';
import type { WorkspaceRole } from './adminWorkspace';
import type { WorkspaceRpc } from './useAdminWorkspace';

export function useWorkspaceRole(userId: string | undefined, rpc: WorkspaceRpc) {
  const [profile, setProfile] = useState<{ id: string; role: WorkspaceRole | null; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    Promise.resolve(rpc('staff_workspace_role')).then(({ data, error }) => {
      if (!active) return;
      const role = data === 'Company' || data === 'Ireland' || data === 'UK' ? data : null;
      setProfile({ id: userId, role, error: error?.message ?? null });
    }, () => { if (active) setProfile({ id: userId, role: null, error: 'Could not resolve your workspace.' }); });
    return () => { active = false; };
  }, [attempt, rpc, userId]);
  const matching = userId && profile?.id === userId ? profile : null;
  return { role: matching?.role ?? null, error: matching?.error ?? null, loading: Boolean(userId && !matching),
    retry: () => { setProfile(null); setAttempt(value => value + 1); } };
}
