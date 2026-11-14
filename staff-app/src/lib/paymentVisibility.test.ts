import { describe, expect, it } from 'vitest';
import { paymentAmount } from './shipment';
import { getPaymentSummary } from './invoice';

describe('confirmed invoice visibility', () => {
  it('shows the final charge instead of a stale estimate or cash received', () => {
    const invoice = { invoiceNumber: 'INV-1', currency: 'EUR', items: [{ quantity: 2, unitPrice: 100 }], discount: 20, taxRate: 10, payments: [{ amount: 50 }] };
    const shipment = { metadata: { invoice, pricing: { total: 150 }, payment: { amount: 50 } } } as any;
    expect(paymentAmount(shipment)).toBe('€198.00');
    expect(getPaymentSummary(invoice)).toEqual({ total: 198, paidAmount: 50, balance: 148 });
  });
  it('keeps zero-value issued invoices visible', () => {
    expect(paymentAmount({ metadata: { invoice: { invoiceNumber: 'INV-2', currency: 'GBP', items: [] } } } as any)).toBe('£0.00');
  });
});
