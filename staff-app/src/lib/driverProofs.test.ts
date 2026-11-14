import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ from:vi.fn(), signed:vi.fn(), order:vi.fn() }));
vi.mock('./supabase', () => ({ supabase:{from:mocks.from,storage:{from:() => ({createSignedUrl:mocks.signed})}} }));
import { loadDriverProofs } from './driverProofs';

describe('photo refresh isolation from collection prices', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const chain = {select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),is:vi.fn().mockReturnThis(),order:mocks.order};
    mocks.from.mockReturnValue(chain);
  });
  it('refreshes separate seal and goods photos without reading invoices or shipments', async () => {
    mocks.order.mockResolvedValue({data:[{id:'seal',proof_type:'seal',storage_path:'seal.jpg'},{id:'goods',proof_type:'pickup_departure',storage_path:'goods.jpg'}],error:null});
    mocks.signed.mockImplementation(async path => ({data:{signedUrl:'signed/'+path},error:null}));
    const result = await loadDriverProofs('stop');
    expect(result.map(p=>[p.proof_type,p.signedUrl])).toEqual([['seal','signed/seal.jpg'],['pickup_departure','signed/goods.jpg']]);
    expect(mocks.from.mock.calls).toEqual([['driver_proofs']]);
  });
  it('reports photo read failure without falling back to a full collection/invoice reload', async () => {
    mocks.order.mockResolvedValue({error:{message:'Offline'}});
    await expect(loadDriverProofs('stop')).rejects.toMatchObject({message:'Offline'});
    expect(mocks.from.mock.calls).toEqual([['driver_proofs']]);
    expect(mocks.signed).not.toHaveBeenCalled();
  });
});
