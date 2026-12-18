import { useCallback, useEffect, useRef, useState } from 'react';

export const LEGAL_VERSION = '2026-12-18';
export const PUBLIC_WEBSITE = 'https://www.zimbabweshipping.com';
export const ENDONAI = 'https://endonai.com';
export type MaintenanceStatus = { enabled: boolean; owner: boolean; message: string; resumeAt: string | null };
export type MaintenanceReader = () => PromiseLike<{ data: unknown; error: { message: string } | null }>;

export function useMaintenance(read: MaintenanceReader, identity: string | null) {
  const [state, setState] = useState<MaintenanceStatus | null>(null);
  const [verified, setVerified] = useState<string | null>(null);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++request.current;
    try {
      const { data, error } = await read();
      if (id === request.current && !error && data) {
        setState(data as MaintenanceStatus);
        setVerified(identity);
      }
    } catch { /* Keep the last confirmed status during a network interruption. */ }
  }, [identity, read]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    return () => { request.current++; clearInterval(timer); };
  }, [refresh]);
  const owner = state?.owner === true && identity !== null && verified === identity;
  return { state, owner, blocked: state?.enabled === true && !owner, refresh };
}
