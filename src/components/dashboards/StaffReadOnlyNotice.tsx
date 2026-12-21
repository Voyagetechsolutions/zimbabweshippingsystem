import { useEffect, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

export default function StaffReadOnlyNotice() {
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data, error } = await supabase.rpc('staff_writes_blocked' as never);
        if (active && !error) setBlocked(data === true);
      } catch {
        // The database still enforces write access if the notice cannot refresh.
      }
    };
    void load();
    const interval = window.setInterval(load, 30_000);
    window.addEventListener('focus', load);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', load);
    };
  }, []);

  if (!blocked) return null;
  return <div role="status" className="flex items-start justify-center gap-2 border-b bg-amber-50 px-4 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
    <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
    <p><strong>Staff read-only mode is active.</strong> You can view records. Changes are paused.</p>
  </div>;
}
