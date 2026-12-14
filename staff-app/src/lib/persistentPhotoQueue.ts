import storage from './collectionKeyValue';
import {requestId} from './collectionSubmission';
import {supabase} from './supabase';
import {retainProofFile,readProofFile,removeProofFile} from './proofFile';
export type QueuedPhoto={id:string;uri:string;proofType:string;stopId:string;shipmentId:string;driverId:string;queuedAt:string;proofId?:string;storagePath?:string;lastError?:string};
const KEY='driver-photo-queue-v1';
let mutation:Promise<unknown>=Promise.resolve();
const read=async():Promise<QueuedPhoto[]>=>{const raw=await storage.getItem(KEY);if(!raw)return [];const rows=JSON.parse(raw);if(!Array.isArray(rows))throw new Error('Saved photo queue needs recovery. Keep this app data intact.');return rows;};
function change<T>(action:(rows:QueuedPhoto[])=>Promise<T>){const next=mutation.catch(()=>undefined).then(async()=>action(await read()));mutation=next;return next;}
export async function queuePhoto(entry:Omit<QueuedPhoto,'id'|'queuedAt'>){
 const uri=await retainProofFile(entry.uri);
 return change(async rows=>{const photo={...entry,uri,id:requestId(),proofId:entry.proofId||requestId(),queuedAt:new Date().toISOString()};await storage.setItem(KEY,JSON.stringify([...rows,photo]));return photo;});
}
export async function pendingPhotos(stopId:string,user?:string){await mutation.catch(()=>undefined);return(await read()).filter(p=>p.stopId===stopId&&(!user||p.driverId===user));}
export async function queuedPhotoCount(stopId?:string){await mutation.catch(()=>undefined);return(await read()).filter(p=>!stopId||p.stopId===stopId).length;}
export type FlushResult={uploaded:number;dropped:number;remaining:number};
let running:Promise<FlushResult>|null=null;
async function flush():Promise<FlushResult>{
 const {data}=await supabase.auth.getSession();const user=data.session?.user.id;let uploaded=0;
 await change(async rows=>{for(const p of rows)p.proofId ||= requestId();await storage.setItem(KEY,JSON.stringify(rows));});
 for(const photo of await read()){
  if(photo.driverId!==user)continue;
  try{
   const uri=await retainProofFile(photo.uri);
   if(uri!==photo.uri){photo.uri=uri;await change(async rows=>{const saved=rows.find(p=>p.id===photo.id);if(saved)saved.uri=uri;await storage.setItem(KEY,JSON.stringify(rows));});}
   const bytes=await readProofFile(photo.uri);if(!bytes.byteLength)throw new Error('Saved photo file is empty. Retake this proof.');
   const path=photo.storagePath||`${photo.driverId}/${photo.shipmentId}/${photo.stopId}-${photo.proofType}-${photo.proofId}.jpg`;
   const upload=await supabase.storage.from('driver-proofs').upload(path,bytes,{contentType:'image/jpeg',upsert:false});
   if(upload.error&&String(upload.error.statusCode)!=='409'&&!/already exists|duplicate/i.test(upload.error.message))throw upload.error;
   const row=await supabase.rpc('register_driver_proof',{p_id:photo.proofId,p_shipment_id:photo.shipmentId,p_stop_id:photo.stopId,p_proof_type:photo.proofType,p_storage_path:path});
   if(row.error)throw row.error;
   await change(async rows=>storage.setItem(KEY,JSON.stringify(rows.filter(p=>p.id!==photo.id))));
   await removeProofFile(photo.uri).catch(()=>undefined);uploaded++;
  }catch(error:any){await change(async rows=>{const current=rows.find(p=>p.id===photo.id);if(current)current.lastError=error.message||'Photo synchronization failed';await storage.setItem(KEY,JSON.stringify(rows));});}
 }
 return {uploaded,dropped:0,remaining:(await read()).length};
}
export function flushPhotoQueue(){if(!running)running=flush().finally(()=>{running=null;});return running;}
