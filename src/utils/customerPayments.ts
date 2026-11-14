export function recordedInvoicePayments(invoice:any):Array<{id:string;amount:number;date:string|null;method:string;reference:string}> {
 return (Array.isArray(invoice?.payments)?invoice.payments:[]).filter((p:any)=>Number.isFinite(Number(p.amount))&&Number(p.amount)>0).map((p:any,i:number)=>({id:String(p.id||`payment-${i}`),amount:Number(p.amount),date:p.date||p.createdAt||null,method:String(p.method||'Recorded payment'),reference:String(p.reference||'')}));
}
