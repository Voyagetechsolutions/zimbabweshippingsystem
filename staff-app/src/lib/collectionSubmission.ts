import AsyncStorage from './collectionKeyValue';
import { supabase } from './supabase';
import { readCollectionJSON, writeCollectionJSON, removeCollectionRecord } from './collectionStorage';
export const requestId = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.floor(Math.random()*16);return(c==='x'?r:(r&3)|8).toString(16);});
const paused=new Set<string>();
export function pauseCollectionRetry(user:string,stop:string){const scope=user+':'+stop;paused.add(scope);return()=>{paused.delete(scope);};}
const key=(user:string,stop:string)=>`driver-collection-pending:${user}:${stop}`;
export type CollectionCompletion={detailsConfirmed:boolean;notes:string|null};
export type CollectionSubmission={id:string;invoice:Record<string,unknown>;completion?:CollectionCompletion;collectedAt?:string;state?:'pending'|'failed';attempts?:number;lastError?:string;nextAttemptAt?:number};
export const pendingCollection=(user:string,stop:string)=>readCollectionJSON<CollectionSubmission>(user,key(user,stop));
const loyaltyKey = (user: string, stop: string) => `driver-loyalty-pending:${user}:${stop}`;
export const pendingLoyalty = (user: string, stop: string) => readCollectionJSON<{ code: string }>(user, loyaltyKey(user, stop));
export const clearPendingLoyalty = (user: string, stop: string) => removeCollectionRecord(loyaltyKey(user, stop));
export function savePendingLoyalty(user: string, stop: string, code: string) {
  if (!/^zs-loyalty:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(code)) throw new Error('Scan a Zimbabwe Shipping loyalty card.');
  return writeCollectionJSON(user, loyaltyKey(user, stop), { code });
}
export async function syncPendingLoyalty(user: string, stop: string) {
  const pending = await pendingLoyalty(user, stop);
  if (!pending) return null;
  const { data, error } = await supabase.rpc('loyalty_scan', { p_stop_id: stop, p_code: pending.code });
  if (error) throw error;
  await clearPendingLoyalty(user, stop);
  return data;
}
const receiptId=(value:unknown)=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
async function sendCollection(user:string,stop:string,invoice:Record<string,unknown>,retry=false,completion?:CollectionCompletion){
  let pending=await pendingCollection(user,stop);
  if(retry&&!pending)throw new Error('No pending request remains on this device. Reopen the shipment to view its server-confirmed receipt.');
  const changed=pending&&(JSON.stringify(pending.invoice)!==JSON.stringify(invoice)||JSON.stringify(pending.completion)!==JSON.stringify(completion));
  if(pending&&!retry&&changed){
    if(pending.state!=='failed')throw new Error('An earlier submission is pending. Retry it before changing collection details.');
    // Preserve rejected amounts/payment inputs as encrypted evidence before replacing them.
    await writeCollectionJSON(user,`driver-collection-archive:${user}:${stop}:${pending.id}`,pending);pending=null;
  }
  const request:CollectionSubmission=pending||{id:requestId(),invoice,...(completion?{completion,collectedAt:new Date().toISOString()}:{})};
  request.state='pending';request.attempts=(request.attempts||0)+1;
  await writeCollectionJSON(user,key(user,stop),request);
  try{
    const session=await supabase.auth.getSession();
    if(session.data.session?.user.id!==user)throw new Error('Sign in as the driver who owns this pending collection before retrying.');
    if (request.completion) await syncPendingLoyalty(user, stop);
    const {data,error}=await supabase.rpc('submit_driver_collection_v2',{
      p_stop_id:stop,p_submission_id:request.id,p_invoice:request.collectedAt?{...request.invoice,deviceCollectedAt:request.collectedAt}:request.invoice,p_complete:Boolean(request.completion),
      p_details_confirmed:request.completion?.detailsConfirmed||false,p_notes:request.completion?.notes||null,
    });
    if(error)throw error;
    if(!receiptId(data?.receiptId)||(request.completion&&!receiptId(data?.completionReceiptId)))throw new Error('The server did not return a confirmed collection receipt. The request remains Pending Sync.');
    if(!request.completion){
      const draftKey=`driver_handover_draft:${user}:${stop}`;
      const draft=await readCollectionJSON<Record<string,unknown>>(user,draftKey);
      if(draft)await writeCollectionJSON(user,draftKey,{...draft,expectedInvoice:data.invoice,payment:{amount:'',method:'Cash'},amountPaid:0});
    }
    await removeCollectionRecord(key(user,stop));
    if(request.completion) await removeCollectionRecord(`driver_handover_draft:${user}:${stop}`).catch(()=>undefined);
    return data;
  }catch(error:any){
    const rejected=/^(P0001|42501|22\w{3}|23\w{3}|PGRST202)$/.test(error.code||'');
    request.state=rejected?'failed':'pending';request.lastError=error.message||'Connection interrupted';
    request.nextAttemptAt=Date.now()+Math.round(Math.min(300000,10000*2**Math.min(request.attempts||1,5))*(0.8+Math.random()*0.4));
    await writeCollectionJSON(user,key(user,stop),request);
    // Telemetry cannot know about a fully offline phone until it reconnects.
    void supabase.rpc('report_collection_sync',{p_stop_id:stop,p_submission_id:request.id,p_state:request.state,p_error_code:error.code||'NETWORK',p_error_message:request.lastError,p_request:request.invoice}).then(()=>undefined,()=>undefined);
    throw error;
  }
}
const active=new Map<string,Promise<any>>();
/** Only a definitive rejection is safe to replace. Preserve its original money inputs. */
export async function archiveRejectedCollection(user:string,stop:string) {
 if(active.has(key(user,stop)))throw new Error('Wait for the saving request to finish.');
 const pending=await pendingCollection(user,stop);
 if(!pending)return;
 if(pending.state!=='failed')throw new Error('The server may already have received this payment. Retry the original pending request first.');
 await writeCollectionJSON(user,`driver-collection-archive:${user}:${stop}:${pending.id}`,pending);
 await removeCollectionRecord(key(user,stop));
}
export function submitCollection(user:string,stop:string,invoice:Record<string,unknown>,retry=false,completion?:CollectionCompletion){
 const scope=key(user,stop);if(active.has(scope))return Promise.reject(new Error('A collection request is already saving. Wait for it to finish.'));
 const request=sendCollection(user,stop,invoice,retry,completion).finally(()=>active.delete(scope));active.set(scope,request);return request;
}
export async function retryPendingCollections(user:string){
 const prefix=`driver-collection-pending:${user}:`;const keys=(await AsyncStorage.getAllKeys()).filter(k=>k.startsWith(prefix));
 for(const storageKey of keys){const stop=storageKey.slice(prefix.length);try{const pending=await pendingCollection(user,stop);if(!paused.has(user+':'+stop)&&pending&&pending.invoice.validationVersion===2&&pending.state!=='failed'&&(!pending.nextAttemptAt||pending.nextAttemptAt<=Date.now())){const result=await submitCollection(user,stop,{},true);if(result.completionReceiptId)await removeCollectionRecord(`driver_handover_draft:${user}:${stop}`);}}catch{/* Original record and error remain available for recovery. */}}
}

export async function readPendingCollectionRecords(user:string){
 const prefix=`driver-collection-pending:${user}:`;const keys=(await AsyncStorage.getAllKeys()).filter(k=>k.startsWith(prefix));
 return Promise.all(keys.map(async storageKey=>{const stopId=storageKey.slice(prefix.length);try{return {stopId,request:await pendingCollection(user,stopId),error:null};}catch(error:any){return {stopId,request:null,error:error.message||'Original record could not be read. Keep it intact.'};}}));
}
