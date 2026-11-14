import {useEffect,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {supabase} from '@/integrations/supabase/client';
export function useSuperAdmin() {
 const {user}=useAuth(); const [allowed,setAllowed]=useState(false),[loading,setLoading]=useState(true);
 useEffect(()=>{let live=true;setAllowed(false);setLoading(true);
 if(!user){setLoading(false);return;}
 void (supabase.rpc as any)('is_super_admin').then(({data,error}:any)=>{if(live){setAllowed(!error&&data===true);setLoading(false);}}).catch(()=>{if(live)setLoading(false);});
 return ()=>{live=false;};},[user?.id]);
 return {allowed,loading};
}
