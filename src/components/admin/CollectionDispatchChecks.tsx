import {useState} from 'react';
import {supabase} from '@/integrations/supabase/client';
export default function CollectionDispatchChecks(){
 const[rows,setRows]=useState<any[]|null>(null),[error,setError]=useState('');
 const load=async()=>{const r=await(supabase as any).rpc('collection_dispatch_exceptions');if(r.error)setError(r.error.message);else{setRows(r.data||[]);setError('');}};
 return <div className="rounded border p-3 space-y-2"><h3 className="font-semibold">Booking and dispatch exceptions</h3><button className="rounded border p-2" onClick={()=>void load()}>Check country, collection period and missing stops</button>{error?<p role="alert">{error}</p>:null}{rows?.map(r=><p key={r.shipmentId}><strong>{r.reference}</strong> · {r.region} · {r.route||'Unassigned'} · {r.date} · {r.period} — {r.issue}</p>)}{rows?.length===0?<p>No collection assignment exceptions found.</p>:null}</div>;
}
