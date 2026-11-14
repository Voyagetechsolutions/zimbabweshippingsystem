import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ getItem:vi.fn(),setItem:vi.fn(),removeItem:vi.fn(),rpc:vi.fn(),upload:vi.fn(),getSession:vi.fn() }));
vi.mock('@react-native-async-storage/async-storage',()=>({default:mocks}));
vi.mock('./supabase',()=>({supabase:{rpc:mocks.rpc,auth:{getSession:mocks.getSession},storage:{from:()=>({upload:mocks.upload})}}}));
import { queuePhoto, flushPhotoQueue } from './photoQueue';
let raw: string | null;
beforeEach(()=>{vi.resetAllMocks();raw=null;mocks.getItem.mockImplementation(async()=>raw);mocks.setItem.mockImplementation(async(_key,value)=>{raw=value;});mocks.getSession.mockResolvedValue({data:{session:{user:{id:'driver'}}}});vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,arrayBuffer:async()=>new Uint8Array([1,2]).buffer}));});
it('reuses the photo path and proof ID after a failed metadata write',async()=>{
  await queuePhoto({uri:'file://photo.jpg',proofType:'pickup_departure',stopId:'stop',shipmentId:'shipment',driverId:'driver'});
  mocks.upload.mockResolvedValueOnce({error:null}).mockResolvedValueOnce({error:{statusCode:'409',message:'Already exists'}});
  mocks.rpc.mockResolvedValueOnce({error:{message:'Network failed'}}).mockResolvedValueOnce({error:null});
  expect(await flushPhotoQueue()).toMatchObject({uploaded:0,remaining:1});
  expect(await flushPhotoQueue()).toMatchObject({uploaded:1,remaining:0});
  expect(mocks.upload.mock.calls[0][0]).toBe(mocks.upload.mock.calls[1][0]);
  expect(mocks.rpc.mock.calls[0][1].p_id).toBe(mocks.rpc.mock.calls[1][1].p_id);
});
it('does not upload another signed-in drivers pending photographs',async()=>{
  await queuePhoto({uri:'file://photo.jpg',proofType:'pickup_departure',stopId:'stop',shipmentId:'shipment',driverId:'other'});
  expect(await flushPhotoQueue()).toMatchObject({uploaded:0,remaining:1});expect(mocks.upload).not.toHaveBeenCalled();
});
it('rejects queue storage failure so the UI cannot claim a saved photo',async()=>{
  mocks.setItem.mockRejectedValue(new Error('Disk full'));
  await expect(queuePhoto({uri:'file://photo.jpg',proofType:'pickup_departure',stopId:'stop',shipmentId:'shipment',driverId:'driver'})).rejects.toThrow('Disk full');
});
