import {expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({from:vi.fn()}));
vi.mock('./supabase',()=>({supabase:mocks}));
import {loadUnfinishedCollections} from './unfinishedCollections';
it('reopens a previous-day arrival without relying on device drafts and excludes missing/deleted bookings',async()=>{
 const calls:any[]=[];
 mocks.from.mockImplementation((table:string)=>{
  const chain:any={};
  for(const method of ['select','eq','neq','gte','order','in'])chain[method]=(...args:any[])=>{calls.push([table,method,...args]);return chain;};
  chain.limit=async()=>table==='driver_runs'?{data:[{id:'old-run',run_date:'2026-11-19',route_name:'London'}]}:{data:[
   {id:'arrival',run_id:'old-run',shipment_id:'shipment',shipment:{id:'shipment',tracking_number:'ZS-TEST',metadata:{sender:{name:'Test'}}}},
   {id:'deleted',run_id:'old-run',shipment:{deleted_at:'2026-11-26'}},
   {id:'inaccessible',run_id:'old-run',shipment:null}
  ]};
  return chain;
 });
 const rows=await loadUnfinishedCollections('driver');
 expect(rows).toHaveLength(1);
 expect(rows[0]).toMatchObject({runDate:'2026-11-19',stop:{id:'arrival',shipmentId:'shipment',kind:'collection',trackingNumber:'ZS-TEST'}});
 expect(calls).toContainEqual(['driver_runs','eq','driver_id','driver']);
 expect(calls).toContainEqual(['driver_runs','neq','status','cancelled']);
 expect(calls).toContainEqual(['driver_run_stops','eq','status','arrived']);
 expect(calls).toContainEqual(['driver_run_stops','in','run_id',['old-run']]);
});
