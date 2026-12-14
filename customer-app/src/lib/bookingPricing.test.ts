import {expect,it,vi} from 'vitest';
vi.mock('./supabase',()=>({supabase:{}}));
import {draftLines,EMPTY_DRAFT} from './booking';
it('prices mixed shipping drums together and keeps purchases separate in the customer total',()=>{
 const tiers=[{minQuantity:1,maxQuantity:1,unitPrice:280},{minQuantity:2,maxQuantity:4,unitPrice:260},{minQuantity:5,maxQuantity:null,unitPrice:250}];
 const plastic={id:'plastic_drum',label:'Plastic drum',priceUK:280,priceIE:360,priceTiersUK:tiers};
 const metal={...plastic,id:'metal_drum',label:'Metal drum'};
 const result=draftLines({...EMPTY_DRAFT,items:{plastic_drum:2,metal_drum:3},purchaseDrums:{type:'metal',quantity:2}}, {catalogue:[plastic,metal],fees:{metalDrumPurchase:40}} as any,'self_collection');
 expect(result.lines.map(l=>[l.qty,l.unit])).toEqual([[2,250],[3,250],[2,40]]);expect(result.estimate).toBe(1330);
});
