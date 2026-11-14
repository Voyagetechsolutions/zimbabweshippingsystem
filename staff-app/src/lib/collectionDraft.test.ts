import {describe,it,expect} from 'vitest';
import {draftRequiresReview,draftFinancialPayload,collectionDraftPayment} from './collectionDraft';
describe('restoring financial drafts against office edits',()=>{
 it('restores a known base snapshot regardless of JSON key order',()=>expect(draftRequiresReview({expectedInvoice:{currency:'GBP',items:[{quantity:1,unitPrice:100}]}},{items:[{unitPrice:100,quantity:1}],currency:'GBP'})).toBe(false));
 it('does not put stale local prices over a newer office invoice',()=>expect(draftRequiresReview({expectedInvoice:{items:[{quantity:1,unitPrice:100}]}},{items:[{quantity:1,unitPrice:200}]})).toBe(true));
 it('requires explicit review of legacy drafts with unknown invoice versions',()=>expect(draftRequiresReview({items:[{unitPrice:'250',quantity:'4'}]},null)).toBe(true));
 it('preserves separately entered cash for office review rather than treating it as the price',()=>expect(draftFinancialPayload({items:[{unitPrice:'250',quantity:'4'}],payment:{amount:'500',method:'Cash'}})).toMatchObject({amountPaid:500,paymentMethod:'Cash',items:[{unitPrice:'250',quantity:'4'}]}));
});

describe('payment recovery when invoice fields are collapsed',()=>{
 it('keeps recovered cash when the form is not mounted',()=>expect(collectionDraftPayment(undefined,{amount:'250',method:'Cash on collection'})).toEqual({amount:'250',method:'Cash on collection'}));
 it('honors an intentionally cleared live cash field',()=>expect(collectionDraftPayment({amount:'',method:'Cash'},{amount:'250',method:'Cash'}).amount).toBe(''));
 it('does not invent a cash receipt when no draft exists',()=>expect(collectionDraftPayment(null,null).amount).toBe(''));
});
