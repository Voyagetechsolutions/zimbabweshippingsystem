import {describe,expect,it} from 'vitest';
import {catalogueUnitPrice,cataloguePriceSummary,shippingDrumQuantity} from './cataloguePricing';
const tiers=[{minQuantity:1,maxQuantity:1,unitPrice:280},{minQuantity:2,maxQuantity:4,unitPrice:260},{minQuantity:5,maxQuantity:null,unitPrice:250}];
const plastic={id:'plastic_drum',label:'Plastic drum',description:'',priceUK:280,priceIE:360,priceTiersUK:tiers};
const metal={...plastic,id:'metal_drum',label:'Metal drum'};
describe('database catalogue quantity pricing',()=>{
 it.each([[1,280],[2,260],[3,260],[4,260],[5,250],[6,250]])('prices %s drums at %s each',(quantity,price)=>expect(catalogueUnitPrice(plastic,'United Kingdom',quantity)).toBe(price));
 it('combines shipping types but excludes purchases, seals and other items',()=>{
  expect(shippingDrumQuantity({plastic_drum:2,metal_drum:3,seal:10,trunk:1})).toBe(5);
  const total=shippingDrumQuantity({plastic_drum:2,metal_drum:3});
  expect(catalogueUnitPrice(plastic,'United Kingdom',total)).toBe(250);
  expect(catalogueUnitPrice(metal,'United Kingdom',total)).toBe(250);
 });
 it('retains the Irish catalogue rate and custom quote items',()=>{
  expect(catalogueUnitPrice(plastic,'Ireland',5)).toBe(360);
  expect(catalogueUnitPrice({...plastic,id:'custom',priceUK:null,priceTiersUK:undefined},'United Kingdom',5)).toBeNull();
 });
 it('reads amended database values without relying on constants or stale marketing text',()=>{
  const changed={...plastic,priceTiersUK:tiers.map(t=>({...t,unitPrice:t.unitPrice+13}))};
  expect(catalogueUnitPrice(changed,'United Kingdom',5)).toBe(263);
  expect(cataloguePriceSummary(changed,'United Kingdom')).toBe('1 drum: £293 each; 2–4 drums: £273 each; 5+ drums: £263 each');
 });
});
