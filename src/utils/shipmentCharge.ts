import { calculateInvoiceTotals } from './invoiceTotals';
// Charge is separate from money received. A booking estimate is not a driver submission.
export function shipmentCharge(metadata: any): { amount: number; currency: string; source: string } | null {
  const m = metadata || {};
  const invoice = m.invoice;
  if (invoice && !invoice.deletedAt && (invoice.invoiceNumber || (Array.isArray(invoice.items) && invoice.items.length))) {
    return { amount: calculateInvoiceTotals(invoice).total,
      currency: invoice.currency || m.pricing?.currency || 'GBP',
      source: invoice.invoiceNumber ? 'invoice' : m.driverCollection?.recordedAt ? 'driver' : 'booking estimate' };
  }
  if (m.driverCollection?.recordedAt && m.driverCollection.total != null && Number.isFinite(Number(m.driverCollection.total))) {
    return { amount:Number(m.driverCollection.total), currency:m.driverCollection.currency || 'GBP', source:'driver' };
  }
  const amount = [m.pricing?.finalAmount,m.pricing?.total,m.totalAmount,m.total,m.amount,m.cost,m.price,m.quotedAmount]
    .find(value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)));
  return amount === undefined ? null : { amount:Number(amount), currency:m.pricing?.currency || 'GBP', source:'booking estimate' };
}

export function shipmentChargeText(metadata: any): string {
  const charge = shipmentCharge(metadata);
  if (!charge) return 'Amount to be confirmed';
  const symbol = charge.currency === 'GBP' ? '£' : charge.currency === 'EUR' ? '€' : charge.currency === 'USD' ? '$' : charge.currency + ' ';
  return symbol + charge.amount.toFixed(2) + (charge.source === 'booking estimate' ? ' (booking estimate)' : '');
}
