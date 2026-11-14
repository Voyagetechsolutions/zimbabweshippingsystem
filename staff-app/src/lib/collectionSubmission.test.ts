import {beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({values:new Map<string,string>(),diskError:false,rpc:vi.fn(),auth:{getSession:vi.fn()},answers:[] as any[]}));
vi.mock('@react-native-async-storage/async-storage',()=>({default:{getItem:async(k:string)=>mocks.values.get(k)||null,setItem:async(k:string,v:string)=>{if(mocks.diskError)throw Error('Storage full');mocks.values.set(k,v);},removeItem:async(k:string)=>{mocks.values.delete(k);},getAllKeys:async()=>[...mocks.values.keys()]}}));
vi.mock('./supabase',()=>({supabase:{rpc:mocks.rpc,auth:mocks.auth}}));
vi.mock('./collectionCipher',async(importOriginal)=>{
 const original=await importOriginal<typeof import('./collectionCipher')>();const {webcrypto}=await import('node:crypto');vi.stubGlobal('crypto',webcrypto);const keys=new Map<string,CryptoKey>();
 return {...original,...original.createCollectionCipher(async(user,create)=>{if(!keys.has(user)){if(!create)throw Error('Missing key');keys.set(user,await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']));}return keys.get(user)!;})};
});
import {submitCollection,pendingCollection,retryPendingCollections,pauseCollectionRetry} from './collectionSubmission';
import {writeCollectionJSON} from './collectionStorage';
const receipt='11111111-1111-4111-8111-111111111111',completion='22222222-2222-4222-8222-222222222222';
const success={data:{receiptId:receipt,completionReceiptId:completion},error:null};
const mainCalls=()=>mocks.rpc.mock.calls.filter(x=>x[0]==='submit_driver_collection_v2');
describe('encrypted collection submission recovery',()=>{
 beforeEach(()=>{mocks.values.clear();mocks.diskError=false;mocks.answers=[];vi.clearAllMocks();mocks.auth.getSession.mockResolvedValue({data:{session:{user:{id:'driver'}}}});mocks.rpc.mockImplementation(async(name:string)=>name==='report_collection_sync'?{data:null,error:null}:mocks.answers.shift()||success);});
 it('encrypts the complete request before transmission and retries a lost response using the same id',async()=>{
 mocks.answers=[{error:{message:'Network failed'}},success];await expect(submitCollection('driver','stop',{amountPaid:500})).rejects.toMatchObject({message:'Network failed'});
 const raw=mocks.values.get('driver-collection-pending:driver:stop')!;expect(raw).not.toContain('amountPaid');expect(JSON.parse(raw).encryptedCollection).toBe(1);
 await submitCollection('driver','stop',{},true);expect(mainCalls()[0][1].p_submission_id).toBe(mainCalls()[1][1].p_submission_id);expect(await pendingCollection('driver','stop')).toBeNull();
 });
 it('rejects overlap so a price-only save cannot be mistaken for collection completion',async()=>{const first=submitCollection('driver','stop',{amountPaid:500});await expect(submitCollection('driver','stop',{amountPaid:500})).rejects.toThrow('already saving');await first;expect(mainCalls()).toHaveLength(1);});
 it('retains Failed requests and their amounts after a definitive validation rejection',async()=>{mocks.answers=[{error:{code:'P0001',message:'Office approval required'}}];await expect(submitCollection('driver','stop',{amountPaid:250})).rejects.toMatchObject({code:'P0001'});const p=await pendingCollection('driver','stop');expect(p?.state).toBe('failed');expect(p?.invoice.amountPaid).toBe(250);});
 it('never clears pending or claims completion without server-generated receipt ids',async()=>{mocks.answers=[{data:{ok:true}}];await expect(submitCollection('driver','stop',{amountPaid:250},false,{detailsConfirmed:true,notes:null})).rejects.toThrow('receipt');expect(await pendingCollection('driver','stop')).not.toBeNull();});
 it('restores completion intent after a module restart and retries the exact same cash once',async()=>{mocks.answers=[{error:{message:'Connection lost'}}];await expect(submitCollection('driver','stop',{amountPaid:250},false,{detailsConfirmed:true,notes:null})).rejects.toBeTruthy();const original=await pendingCollection('driver','stop');vi.resetModules();const restarted=await import('./collectionSubmission');await restarted.submitCollection('driver','stop',{},true);expect(mainCalls()[1][1]).toMatchObject({p_submission_id:original?.id,p_invoice:{amountPaid:250},p_complete:true});});
 it('archives rejected originals before creating a corrected request',async()=>{mocks.answers=[{error:{code:'P0001',message:'Invalid price'}}];await expect(submitCollection('driver','stop',{amountPaid:250})).rejects.toBeTruthy();await submitCollection('driver','stop',{amountPaid:300});expect([...mocks.values.keys()].some(k=>k.startsWith('driver-collection-archive:driver:stop:'))).toBe(true);expect(mainCalls()[0][1].p_submission_id).not.toBe(mainCalls()[1][1].p_submission_id);});
 it('does not auto-retry Failed requests or requests belonging to another user',async()=>{mocks.answers=[{error:{code:'P0001',message:'Invalid price'}}];await expect(submitCollection('driver','stop',{amountPaid:250})).rejects.toBeTruthy();mocks.rpc.mockClear();await retryPendingCollections('other');await retryPendingCollections('driver');expect(mainCalls()).toHaveLength(0);});
 it('does not send another account its predecessor’s financial draft',async()=>{mocks.auth.getSession.mockResolvedValue({data:{session:{user:{id:'other'}}}});await expect(submitCollection('driver','stop',{amountPaid:250})).rejects.toThrow('owns this pending');expect(mainCalls()).toHaveLength(0);});

it('does not transmit when the encrypted durable write fails',async()=>{
 mocks.diskError=true;await expect(submitCollection('driver','disk-stop',{amountPaid:250})).rejects.toThrow('Storage full');expect(mainCalls()).toHaveLength(0);
});
it('pauses recovery while editing, then retries the original completion and clears its draft',async()=>{
 mocks.answers=[{error:{message:'Network lost'}}];await expect(submitCollection('driver','paused-stop',{validationVersion:2,amountPaid:250},false,{detailsConfirmed:true,notes:null})).rejects.toBeTruthy();
 const pending=await pendingCollection('driver','paused-stop');await writeCollectionJSON('driver','driver-collection-pending:driver:paused-stop',{...pending,nextAttemptAt:0});
 await writeCollectionJSON('driver','driver_handover_draft:driver:paused-stop',{items:[],payment:{amount:'250'}});
 mocks.rpc.mockClear();const resume=pauseCollectionRetry('driver','paused-stop');
 try{await retryPendingCollections('driver');expect(mainCalls()).toHaveLength(0);}finally{resume();}
 await retryPendingCollections('driver');expect(mainCalls()).toHaveLength(1);expect(mainCalls()[0][1].p_submission_id).toBe(pending?.id);expect(mocks.values.has('driver_handover_draft:driver:paused-stop')).toBe(false);
});

});
