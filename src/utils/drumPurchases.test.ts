import { describe, expect, it } from 'vitest';
import { bookingQuantityProblem, drumQuantities, setDrumQuantity } from './drumPurchases';
import { editableBooking } from './editableBooking';

describe('independent purchased drums',()=>{
  it('adding plastic retains the existing legacy metal quantity',()=>{
    const mixed=setDrumQuantity({type:'metal',quantity:1},'plastic',2);
    expect(mixed).toEqual({metal:1,plastic:2});
    expect(setDrumQuantity(mixed,'metal',0)).toEqual({metal:0,plastic:2});
    expect(drumQuantities({type:'plastic',quantity:3})).toEqual({metal:0,plastic:3});
  });
  it('recovers both purchases and the full issued quantities from invoice lines',()=>{
    const result=editableBooking({bookingDraft:{items:{plastic_drum:1},purchaseDrums:{type:'metal',quantity:1}},invoice:{invoiceNumber:'INV-1',items:[{description:'Shipping',quantity:2},{description:'Shipping',quantity:1},{description:'Metal drum purchased from us',quantity:2},{description:'Plastic barrel purchased from us',quantity:3}]}},[{id:'plastic_drum',label:'Shipping'}]);
    expect(result.items.plastic_drum).toBe(3);expect(result.purchaseDrums).toEqual({metal:2,plastic:3});
  });
  it('rejects malformed and fractional quantities before saving',()=>{
    for(const quantity of [-1,501,1.5,NaN])expect(bookingQuantityProblem({items:{drum:quantity}})).toBeTruthy();
    expect(bookingQuantityProblem({items:{drum:2},purchaseDrums:{metal:1,plastic:3}})).toBeNull();
  });
});
