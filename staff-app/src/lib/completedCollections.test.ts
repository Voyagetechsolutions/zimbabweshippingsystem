import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ getAllKeys:vi.fn(), multiGet:vi.fn(), from:vi.fn(), rpc:vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default:mocks }));
vi.mock('./supabase', () => ({ supabase:mocks }));
import { loadCompletedCollections, readLocalCollectionRecovery } from './completedCollections';
beforeEach(() => { vi.resetAllMocks(); });
it('reads the original pending price and draft only for the signed-in user, without transmission', async () => {
  mocks.getAllKeys.mockResolvedValue(['driver-collection-pending:driver:stop','driver_handover_draft:driver:stop','driver-collection-pending:other:stop','unrelated']);
  mocks.multiGet.mockResolvedValue([
    ['driver-collection-pending:driver:stop',JSON.stringify({id:'original-request',invoice:{items:[{description:'Trunk',quantity:2,unitPrice:150}],amountPaid:300}})],
    ['driver_handover_draft:driver:stop',JSON.stringify({items:[{description:'Trunk',quantity:'2',unitPrice:'150'}]})],
  ]);
  const result=await readLocalCollectionRecovery('driver');
  expect(mocks.multiGet).toHaveBeenCalledWith(['driver-collection-pending:driver:stop','driver_handover_draft:driver:stop']);
  expect(result.stop.pending.invoice.amountPaid).toBe(300);
  expect(result.stop.draft.items[0].unitPrice).toBe('150');
  expect(mocks.rpc).not.toHaveBeenCalled(); expect(mocks.from).not.toHaveBeenCalled();
});
it('does not invent a pending price on another device with empty storage', async () => {
  mocks.getAllKeys.mockResolvedValue([]);
  expect(await readLocalCollectionRecovery('driver')).toEqual({});
  expect(mocks.multiGet).not.toHaveBeenCalled();
});
it('keeps a damaged local record intact and reports that it cannot be read', async () => {
  mocks.getAllKeys.mockResolvedValue(['driver-collection-pending:driver:stop']);
  mocks.multiGet.mockResolvedValue([['driver-collection-pending:driver:stop','{broken']]);
  expect((await readLocalCollectionRecovery('driver')).stop.error).toMatch(/Keep the app data intact/);
});
it('loads completed historical collections only from this driver assigned runs', async () => {
  const calls:any[]=[];
  mocks.from.mockImplementation((table:string) => {
    const chain:any={};
    for(const method of ['select','eq','gte','order','in']) chain[method]=(...args:any[])=>{calls.push([table,method,...args]);return chain;};
    chain.limit=async()=>table==='driver_runs'?{data:[{id:'old-run',run_date:'2026-10-17',route_name:'NOTTINGHAM'}]}:{data:[{id:'collected',run_id:'old-run',shipment_id:'shipment',completed_at:'2026-10-17T12:00:00Z',shipment:{id:'shipment',tracking_number:'ZS-TEST'}}]};
    return chain;
  });
  const rows=await loadCompletedCollections('driver');
  expect(calls).toContainEqual(['driver_runs','eq','driver_id','driver']);
  expect(calls).toContainEqual(['driver_run_stops','in','run_id',['old-run']]);
  expect(calls).toContainEqual(['driver_run_stops','eq','status','completed']);
  expect(calls).toContainEqual(['driver_run_stops','eq','stop_type','collection']);
  expect(rows[0].runDate).toBe('2026-10-17');
});
