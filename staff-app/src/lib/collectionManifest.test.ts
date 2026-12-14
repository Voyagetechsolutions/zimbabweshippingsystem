import {beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({cache:new Map<string,any>(),rows:{} as Record<string,any[]>,user:'driver',failure:false,calls:0}));
vi.mock('./collectionStorage',()=>({readCollectionJSON:async(_user:string,key:string)=>state.cache.get(key)||null,writeCollectionJSON:async(_user:string,key:string,value:any)=>{state.cache.set(key,value);}}));
vi.mock('./supabase',()=>({supabase:{auth:{getSession:async()=>({data:{session:{user:{id:state.user}}}})},from:(table:string)=>{
 state.calls++;const query:any={select:()=>query,in:()=>query,is:()=>query,order:()=>query,abortSignal:()=>query,then:(resolve:any)=>Promise.resolve({data:state.rows[table]||[],error:state.failure?{message:'offline'}:null}).then(resolve)};return query;
}}}));
import {prepareCollectionManifest} from './collectionManifest';
const stops=[{id:'a',shipmentId:'shipment-a',status:'planned'},{id:'b',shipmentId:'shipment-b',status:'arrived'}];
describe('whole assigned collection manifest',()=>{
 beforeEach(()=>{state.cache.clear();state.calls=0;state.user='driver';state.failure=false;state.rows={driver_run_stops:stops.map(s=>({id:s.id,shipment_id:s.shipmentId})),shipments:stops.map(s=>({id:s.shipmentId,metadata:{invoice:{total:s.id==='a'?280:520}}})),driver_invoices:[{id:'invoice-a',stop_id:'a'}],driver_proofs:[{id:'seal-b',stop_id:'b',proof_type:'seal'}]};});
 it('downloads every stop before it is opened and keeps handover data separate from pending cash',async()=>{
  state.cache.set('pending-price-a',{cash:140});await prepareCollectionManifest('driver',stops);
  expect(state.calls).toBe(6);expect(state.cache.get('driver-collection-screen:driver:a')[0].data.id).toBe('invoice-a');
  expect(state.cache.get('driver-collection-screen:driver:b')[1].data[0].id).toBe('seal-b');
  expect(state.cache.get('driver-collection-screen:driver:b')[3].data.metadata.invoice.total).toBe(520);
  expect(state.cache.get('pending-price-a')).toEqual({cash:140});
  await prepareCollectionManifest('driver',stops);expect(state.calls).toBe(6);
 });
 it('preserves old evidence when a refresh fails and does not mark partial downloads ready',async()=>{
  const saved=[{data:{id:'original'}}];state.cache.set('driver-collection-screen:driver:a',saved);state.failure=true;
  await expect(prepareCollectionManifest('driver',stops)).rejects.toThrow('not fully downloaded');
  expect(state.cache.get('driver-collection-screen:driver:a')).toBe(saved);expect(state.cache.has('driver-collection-screen:driver:a:downloaded')).toBe(false);
 });
 it('rejects changed ownership/missing rows instead of caching empty shipment forms',async()=>{
  state.rows.driver_run_stops=[];await expect(prepareCollectionManifest('driver',stops)).rejects.toThrow('assigned collection changed');expect(state.cache.size).toBe(0);
  state.user='other';await expect(prepareCollectionManifest('driver',stops)).rejects.toThrow('Sign in again');
 });
 it('coalesces duplicate downloads and ignores finished stops',async()=>{
  await Promise.all([prepareCollectionManifest('driver',stops),prepareCollectionManifest('driver',stops)]);expect(state.calls).toBe(6);
  await prepareCollectionManifest('driver',[{...stops[0],status:'completed'}]);expect(state.calls).toBe(6);
 });
});
