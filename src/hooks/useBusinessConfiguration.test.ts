import {act,renderHook,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
const mock=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:mock}));
import {useBusinessConfiguration} from './useBusinessConfiguration';
it('refreshes an open screen from the database on focus and preserves unchanged configuration identity',async()=>{
 const payload=(price:number)=>({data:{catalogue:[{id:'plastic_drum',label:'Drum',priceUK:price,priceIE:360,priceTiersUK:[{minQuantity:1,maxQuantity:null,unitPrice:price}]}],configuration:{}},error:null});
 mock.rpc.mockResolvedValue(payload(280));
 const {result,unmount}=renderHook(()=>useBusinessConfiguration());
 await waitFor(()=>expect(result.current.config.catalogue[0]?.priceUK).toBe(280));
 mock.rpc.mockResolvedValue(payload(295));
 act(()=>window.dispatchEvent(new Event('focus')));
 await waitFor(()=>expect(result.current.config.catalogue[0]?.priceUK).toBe(295));
 const unchanged=result.current.config;
 await act(async()=>{window.dispatchEvent(new Event('focus'));});
 expect(result.current.config).toBe(unchanged);
 expect(result.current.loading).toBe(false);unmount();
});
