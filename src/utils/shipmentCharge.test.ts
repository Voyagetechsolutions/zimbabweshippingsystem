import { describe, expect, it } from 'vitest';
import { shipmentChargeText } from './shipmentCharge';
describe('admin charge visibility', () => {
  it('shows unnumbered booking lines as an estimate, separate from cash received', () => {
    expect(shipmentChargeText({invoice:{items:[{quantity:2,unitPrice:280}],currency:'GBP'},payment:{amount:50}})).toBe('£560.00 (booking estimate)');
  });
  it('prefers final booking price and preserves zero without treating cash as a charge', () => {
    expect(shipmentChargeText({pricing:{finalAmount:0,total:250},payment:{amount:50}})).toBe('£0.00 (booking estimate)');
    expect(shipmentChargeText({payment:{amount:50}})).toBe('Amount to be confirmed');
  });
  it('shows saved driver price even without an invoice number', () => {
    expect(shipmentChargeText({driverCollection:{recordedAt:'2026-10-19',total:310,currency:'EUR'}})).toBe('€310.00');
  });
  it('uses corrected invoice lines over the older driver snapshot', () => {
    expect(shipmentChargeText({invoice:{invoiceNumber:'OFFICE-1',currency:'GBP',items:[{quantity:1,unitPrice:300}]},driverCollection:{recordedAt:'2026-10-19',total:250}})).toBe('£300.00');
  });
});
