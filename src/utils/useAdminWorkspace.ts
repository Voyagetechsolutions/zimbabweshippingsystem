import { useCallback, useEffect, useState } from 'react';
import type { WorkspaceRole, WorkspaceView } from './adminWorkspace';

export type WorkspaceRpc = (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: any; error: { message: string } | null }>;

export function useAdminWorkspace(role: WorkspaceRole, rpc: WorkspaceRpc) {
  const [region, setRegion] = useState<string | null>(null);
  const [view, setView] = useState<WorkspaceView>('overview');
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; data: any } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const key = JSON.stringify([role, region, view, page, reload]);

  useEffect(() => {
    let current = true;
    setError('');
    Promise.resolve(rpc('staff_regional_workspace', { p_view: view, p_region: region, p_offset: page * 50 }))
      .then(({ data, error: failure }) => {
        if (!current) return;
        if (failure) setError(failure.message);
        setResult({ key, data: failure ? null : data });
      }, () => { if (current) setError('Could not load the workspace. Please retry.'); });
    return () => { current = false; };
  }, [key, page, region, rpc, view]);

  const refresh = useCallback(() => setReload(value => value + 1), []);
  const changeView = (next: WorkspaceView) => { setPage(0); setView(next); };
  const changeRegion = (next: string | null) => { setPage(0); setRegion(next); };
  const execute = async (name: string, args: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      const { error: failure } = await rpc(name, args);
      if (failure) { setError(failure.message); return false; }
      refresh();
      return true;
    } catch {
      setError('Could not save the change. Please retry.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { view, region, page, changeView, changeRegion, setPage, refresh, error, busy, execute,
    data: result?.key === key ? result?.data : null };
}
