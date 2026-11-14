function canonical(value:any):any { if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));return value??null; }
export function draftRequiresReview(draft:any,currentInvoice:any):boolean {
 return !Object.prototype.hasOwnProperty.call(draft,'expectedInvoice') || JSON.stringify(canonical(draft.expectedInvoice))!==JSON.stringify(canonical(currentInvoice));
}
export function draftFinancialPayload(draft:any){return {items:draft.items||[],currency:draft.currency||'GBP',discount:Number(draft.discount||0),taxRate:Number(draft.taxRate||0),notes:draft.notes||null,amountPaid:Number(draft.payment?.amount||draft.amountPaid||0),paymentMethod:draft.payment?.method||draft.paymentMethod||'Not recorded'};}

export type CollectionPaymentDraft = { amount: string; method: string };
export function collectionDraftPayment(live?: CollectionPaymentDraft | null, recovered?: CollectionPaymentDraft | null): CollectionPaymentDraft {
 return live ?? recovered ?? {amount:'',method:'Cash on collection'};
}
