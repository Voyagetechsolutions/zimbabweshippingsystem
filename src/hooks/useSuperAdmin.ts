import {useEffect,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {supabase} from '@/integrations/supabase/client';
export function useSuperAdmin() {
 const {user}=useAuth();
 const userId = user?.id;
 const [access, setAccess] = useState<{ userId: string; allowed: boolean } | null>(null);

 useEffect(() => {
  if (!userId) {
   setAccess(null);
   return;
  }
  let active = true;
  void supabase.rpc('is_super_admin' as never).then(
   ({ data, error }) => { if (active) setAccess({ userId, allowed: !error && data === true }); },
   () => { if (active) setAccess({ userId, allowed: false }); },
  );
  return () => { active = false; };
 }, [userId]);

 return {
  allowed: !!userId && access?.userId === userId && access.allowed,
  loading: !!userId && access?.userId !== userId,
 };
}
