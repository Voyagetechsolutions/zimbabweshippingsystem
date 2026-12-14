import storage from './collectionKeyValue';
import {readCollectionJSON,writeCollectionJSON,removeCollectionRecord} from './collectionStorage';
import {supabase} from './supabase';
import {isNetworkError} from './offlineQueue';
import {requestId} from './collectionSubmission';
import type {DriverRun} from './routePlan';
export type OrderedRun=DriverRun&{revision:string;driverId:string};
export type OrderProposal={id:string;runId:string;revision:string;stopIds:string[];state:'pending'|'conflict'|'failed';lastError?:string};
const prefix=(user:string)=>`driver-route-order:${user}:`;
const cacheKey=(user:string,run:string)=>`driver-route-cache:${user}:${run}`;
let operations:Promise<unknown>=Promise.resolve();
function locked<T>(action:()=>Promise<T>){const next=operations.catch(()=>undefined).then(action);operations=next;return next;}
export const routeOrderProposal=(user:string,run:string)=>readCollectionJSON<OrderProposal>(user,prefix(user)+run);
export function applyRouteOrder(run:OrderedRun,ids:string[]):OrderedRun{
 const outstanding=run.stops.filter(s=>!['completed','failed'].includes(s.status));
 if(ids.length!==outstanding.length||new Set(ids).size!==ids.length||ids.some(id=>!outstanding.some(s=>s.stopId===id)))throw new Error('Route changed. Refresh before reordering.');
 const positions=outstanding.map(s=>s.stopOrder).sort((a,b)=>a-b);
 const byId=new Map(outstanding.map(s=>[s.stopId,s]));
 return {...run,stops:[...run.stops.filter(s=>['completed','failed'].includes(s.status)),...ids.map((id,i)=>({...byId.get(id)!,stopOrder:positions[i]}))].sort((a,b)=>a.stopOrder-b.stopOrder)};
}
export async function loadOrderedRun(user:string,runId:string){
 let run:OrderedRun;
 const result=await supabase.rpc('driver_route_snapshot',{p_run_id:runId});
 if(result.error){if(!isNetworkError(result.error))throw result.error;const cached=await readCollectionJSON<OrderedRun>(user,cacheKey(user,runId));if(!cached)throw new Error('Open this assigned run online once before working offline.');run=cached;}
 else{run=result.data as OrderedRun;await writeCollectionJSON(user,cacheKey(user,runId),run);}
 const pending=await routeOrderProposal(user,runId);
 if(pending?.state==='pending'&&pending.revision===run.revision)return applyRouteOrder(run,pending.stopIds);
 if(pending?.state==='pending'&&pending.revision!==run.revision&&JSON.stringify(run.stops.filter(s=>!['completed','failed'].includes(s.status)).map(s=>s.stopId))!==JSON.stringify(pending.stopIds)){
  await writeCollectionJSON(user,prefix(user)+runId,{...pending,state:'conflict',lastError:'Dispatch added, completed or reordered stops. Review the latest route before applying your device proposal.'});
 }
 return run;
}
export async function saveRouteOrder(user:string,run:OrderedRun,ids:string[]){
 return locked(async()=>{if(run.driverId!==user)throw new Error('Only the assigned driver can reorder this route.');
  applyRouteOrder(run,ids);
  const old=await routeOrderProposal(user,run.runId);
  if(old&&old.state!=='pending')throw new Error('Review the dispatch conflict before saving another order.');
  const proposal:OrderProposal={id:requestId(),runId:run.runId,revision:old?.revision||run.revision,stopIds:ids,state:'pending'};
  await writeCollectionJSON(user,prefix(user)+run.runId,proposal);
  return syncOne(user,proposal);
 });
}
async function syncOne(user:string,proposal:OrderProposal){
 try{
  const session=await supabase.auth.getSession();if(session.data.session?.user.id!==user)throw new Error('Sign in as the assigned driver to sync this route.');
  const r=await supabase.rpc('reorder_driver_route',{p_run_id:proposal.runId,p_stop_ids:proposal.stopIds,p_revision:proposal.revision});
  if(r.error)throw r.error;
  const run=r.data as OrderedRun;if(!run?.revision)throw new Error('Dispatch did not acknowledge this order.');
  await writeCollectionJSON(user,cacheKey(user,run.runId),run);
  await removeCollectionRecord(prefix(user)+run.runId);return {state:'synced' as const,run};
 }catch(error:any){
  proposal.state=error.code==='40001'?'conflict':isNetworkError(error)||!error.code?'pending':'failed';proposal.lastError=error.message;
  await writeCollectionJSON(user,prefix(user)+proposal.runId,proposal);
  return {state:proposal.state,run:null};
 }
}
export async function syncRouteOrders(user:string){return locked(async()=>{
 for(const key of await storage.getAllKeys()){if(!key.startsWith(prefix(user)))continue;const proposal=await readCollectionJSON<OrderProposal>(user,key);if(proposal?.state==='pending')await syncOne(user,proposal);}
});}
export async function acceptDispatchOrder(user:string,runId:string){return locked(async()=>{
 const r=await supabase.rpc('driver_route_snapshot',{p_run_id:runId});if(r.error)throw r.error;
 await writeCollectionJSON(user,`driver-route-archive:${user}:${runId}:${Date.now()}`,await routeOrderProposal(user,runId));
 await writeCollectionJSON(user,cacheKey(user,runId),r.data);await removeCollectionRecord(prefix(user)+runId);return r.data as OrderedRun;
});}
export async function optimiseAssignedRoute(user:string,run:OrderedRun){return locked(async()=>{
 if(await routeOrderProposal(user,run.runId))throw new Error('Synchronize or review the saved device order before optimizing.');
 const result=await supabase.rpc('optimise_driver_route_checked',{p_run_id:run.runId,p_revision:run.revision});if(result.error)throw result.error;
 const next=result.data as OrderedRun;await writeCollectionJSON(user,cacheKey(user,run.runId),next);return next;
});}
