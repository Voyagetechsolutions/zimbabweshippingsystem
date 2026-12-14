import {beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({disk:new Map<string,any>(),rpc:vi.fn(),getSession:vi.fn()}));
vi.mock('./supabase',()=>({supabase:{rpc:m.rpc,auth:{getSession:m.getSession}}}));
vi.mock('./collectionStorage',()=>({readCollectionJSON:async(_u:string,k:string)=>m.disk.get(k)||null,writeCollectionJSON:async(_u:string,k:string,v:any)=>{m.disk.set(k,structuredClone(v));},removeCollectionRecord:async(k:string)=>{m.disk.delete(k);}}));
vi.mock('./collectionKeyValue',()=>({default:{getAllKeys:async()=>[...m.disk.keys()]}}));
vi.mock('./collectionSubmission',()=>({requestId:()=>crypto.randomUUID()}));
import {applyRouteOrder,saveRouteOrder,loadOrderedRun,syncRouteOrders,acceptDispatchOrder,routeOrderProposal,type OrderedRun} from './driverRouteOrder';
const fixture=():OrderedRun=>({runId:'run',driverId:'driver',revision:'version-1',date:'2026-12-03',routeName:'Northampton',status:'active',startedAt:null,stops:[{stopId:'done',stopOrder:1,status:'completed'},{stopId:'a',stopOrder:2,status:'planned'},{stopId:'b',stopOrder:3,status:'arrived'}] as any});
beforeEach(()=>{m.disk.clear();m.rpc.mockReset();m.getSession.mockResolvedValue({data:{session:{user:{id:'driver'}}}});});
it('keeps completed positions and rejects duplicate, foreign and omitted stops',()=>{const run=fixture();expect(applyRouteOrder(run,['b','a']).stops.map(s=>[s.stopId,s.stopOrder])).toEqual([['done',1],['b',2],['a',3]]);for(const ids of [['a'],['a','a'],['done','a'],['foreign','a']])expect(()=>applyRouteOrder(run,ids)).toThrow('Route changed');});
it('persists an offline proposal before a network call and restores it after a module restart',async()=>{
 m.rpc.mockImplementation(async()=>{expect(m.disk.has('driver-route-order:driver:run')).toBe(true);return{error:{message:'Network request failed'}};});
 expect((await saveRouteOrder('driver',fixture(),['b','a'])).state).toBe('pending');
 vi.resetModules();const restarted=await import('./driverRouteOrder');m.disk.set('driver-route-cache:driver:run',fixture());
 expect((await restarted.loadOrderedRun('driver','run')).stops.map(s=>s.stopId)).toEqual(['done','b','a']);
});
it('keeps conflicting proposals for review and never automatically overwrites dispatch',async()=>{
 m.rpc.mockResolvedValue({error:{code:'40001',message:'Dispatch changed route'}});
 expect((await saveRouteOrder('driver',fixture(),['b','a'])).state).toBe('conflict');m.rpc.mockClear();await syncRouteOrders('driver');expect(m.rpc).not.toHaveBeenCalled();
 expect(await routeOrderProposal('driver','run')).toMatchObject({state:'conflict',stopIds:['b','a']});
});
it('does not upload another driver’s saved sequence',async()=>{m.getSession.mockResolvedValue({data:{session:{user:{id:'other'}}}});await saveRouteOrder('driver',fixture(),['b','a']);expect(m.rpc).not.toHaveBeenCalled();});
it('archives a proposal only after receiving a fresh dispatch snapshot',async()=>{
 m.disk.set('driver-route-order:driver:run',{id:'request',state:'conflict',stopIds:['b','a']});
 m.rpc.mockResolvedValue({data:fixture(),error:null});await acceptDispatchOrder('driver','run');
 expect(m.disk.has('driver-route-order:driver:run')).toBe(false);expect([...m.disk.keys()].some(k=>k.startsWith('driver-route-archive:driver:run:'))).toBe(true);
});
it('acknowledges and removes only a saved order, independently of financial submissions',async()=>{
 m.disk.set('driver-collection-pending:driver:stop',{id:'cash-request',invoice:{amountPaid:310}});
 const fresh={...fixture(),revision:'version-2'};m.rpc.mockResolvedValue({data:fresh,error:null});
 expect((await saveRouteOrder('driver',fixture(),['b','a'])).state).toBe('synced');expect(m.disk.has('driver-route-order:driver:run')).toBe(false);
 expect(m.disk.get('driver-collection-pending:driver:stop').invoice.amountPaid).toBe(310);
});
