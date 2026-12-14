import {supabase} from './supabase';
import {readCollectionJSON,writeCollectionJSON} from './collectionStorage';

type ManifestStop={id:string;shipmentId:string;status:string};
const inFlight=new Map<string,Promise<void>>();
const cacheKey=(user:string,stop:string)=>`driver-collection-screen:${user}:${stop}`;

/** Download the whole assigned handover, without touching monetary drafts or queues. */
export function prepareCollectionManifest(user:string,stops:ManifestStop[]):Promise<void>{
 const active=stops.filter(s=>!['completed','failed'].includes(s.status));
 if(!active.length)return Promise.resolve();
 const key=`${user}:${active.map(s=>s.id).sort().join(',')}`;
 const existing=inFlight.get(key);if(existing)return existing;
 const task=prepare(user,active).finally(()=>{inFlight.delete(key);});inFlight.set(key,task);return task;
}
async function prepare(user:string,stops:ManifestStop[]){
 const auth=await supabase.auth.getSession();
 if(auth.data.session?.user.id!==user)throw Error('Sign in again to download collection details.');
 const needed:ManifestStop[]=[];
 for(const stop of stops){
  const stamp=await readCollectionJSON<number>(user,`${cacheKey(user,stop.id)}:downloaded`);
  if(!stamp||Date.now()-stamp>15*60*1000||!await readCollectionJSON(user,cacheKey(user,stop.id)))needed.push(stop);
 }
 for(let offset=0;offset<needed.length;offset+=50){
  const batch=needed.slice(offset,offset+50),ids=batch.map(s=>s.id),shipments=[...new Set(batch.map(s=>s.shipmentId))];
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),15000);
  const results=await Promise.all([
   supabase.from('driver_invoices').select('stop_id,id,currency,line_items,discount,tax,notes').in('stop_id',ids),
   supabase.from('driver_proofs').select('stop_id,id,proof_type,storage_path').in('stop_id',ids).is('deleted_at',null).order('captured_at',{ascending:false}),
   supabase.from('driver_run_stops').select('id,shipment_id,qr_verified_at,code_verified_at').in('id',ids),
   supabase.from('shipments').select('id,tracking_number,customer_reference,origin,destination,status,created_at,goods_description,driver_description_correction,seals_requested,metadata').in('id',shipments),
   supabase.from('shipment_seals').select('*').in('shipment_id',shipments),
   supabase.from('driver_signatures').select('stop_id,recipient_name').in('stop_id',ids),
  ].map(query=>query.abortSignal(controller.signal))).finally(()=>clearTimeout(timeout));
  const failed=results.find(r=>r.error);if(failed)throw Error('Collection details are not fully downloaded. Reconnect and refresh before going offline.');
  const current=await supabase.auth.getSession();
  if(current.data.session?.user.id!==user)throw Error('The signed-in driver changed during download.');
  for(const stop of batch){
   const stopRow=results[2].data?.find(r=>r.id===stop.id&&r.shipment_id===stop.shipmentId);
   const shipment=results[3].data?.find(r=>r.id===stop.shipmentId);
   if(!stopRow||!shipment)throw Error('An assigned collection changed. Refresh the run before going offline.');
   const data=[results[0].data?.find(r=>r.stop_id===stop.id)||null,results[1].data?.filter(r=>r.stop_id===stop.id)||[],stopRow,shipment,results[4].data?.find(r=>r.shipment_id===stop.shipmentId)||null,results[5].data?.find(r=>r.stop_id===stop.id)||null];
   await writeCollectionJSON(user,cacheKey(user,stop.id),data.map(value=>({data:value,error:null})));
   await writeCollectionJSON(user,`${cacheKey(user,stop.id)}:downloaded`,Date.now());
  }
 }
}
