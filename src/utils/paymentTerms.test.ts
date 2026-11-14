import {describe,expect,it} from 'vitest';
import {paymentBreakdown,policyFromConfig,DEFAULT_PAYMENT_POLICY} from './paymentTerms';
describe('collection payment terms',()=>{
 for(const symbol of ['£','€']) {
  it(`${symbol}999.99 requires full collection payment`,()=>{const r=paymentBreakdown(999.99,'payOnArrival',symbol);expect(r.dueNow).toBe(0);expect(r.dueOnCollection).toBe(999.99);expect(r.dueWithin30Days).toBe(0);expect(r.summary).toContain('in full on collection');});
  it(`${symbol}1000 requires half on collection and balance in 30 days`,()=>{const r=paymentBreakdown(1000,'payOnArrival',symbol);expect(r.dueOnCollection).toBe(500);expect(r.dueWithin30Days).toBe(500);expect(r.summary).toContain('within 30 days of collection');});
 }
 it('preserves every penny when splitting',()=>{const r=paymentBreakdown(1000.01,'payOnArrival');expect(r.dueOnCollection+r.dueWithin30Days).toBeCloseTo(r.total,2);});
 it('cash and bank transfer use the same strict invoice threshold',()=>{for(const m of ['cashOnCollection','standard'] as const){for(const symbol of ['£','€']){const exact=paymentBreakdown(1000,m,symbol);expect(exact.dueOnCollection).toBe(1000);expect(exact.dueWithin30Days).toBe(0);const above=paymentBreakdown(1000.01,m,symbol);expect(above.dueOnCollection).toBe(500.01);expect(above.dueWithin30Days).toBe(500);}}});
 it('does not use a premium to cross the goods threshold',()=>{const r=paymentBreakdown(999,'payOnArrival','£',{payOnArrivalPremiumPercent:10});expect(r.total).toBe(1098.9);expect(r.isSplit).toBe(false);});
 it('does not turn invalid totals into an amount owing',()=>{for(const bad of [NaN,-5,undefined,null])expect(paymentBreakdown(bad as any,'payOnArrival').total).toBe(0);});
});
describe('policyFromConfig', () => {
  it('reads the live configuration', () => {
    expect(policyFromConfig({ depositThreshold: 2000, depositPercent: 25, payOnArrivalPremiumPercent: 10 }))
      .toEqual({ depositThreshold: 2000, depositPercent: 25, payOnArrivalPremiumPercent: 10 });
  });

  it('keeps a zero the office deliberately set', () => {
    // A premium of 0 is a real business choice, not a missing value.
    expect(policyFromConfig({ payOnArrivalPremiumPercent: 0 }).payOnArrivalPremiumPercent).toBe(0);
  });

  it('falls back when a value is missing or unusable', () => {
    expect(policyFromConfig({})).toEqual(DEFAULT_PAYMENT_POLICY);
    expect(policyFromConfig(null)).toEqual(DEFAULT_PAYMENT_POLICY);
    expect(policyFromConfig({ depositThreshold: 'lots' }).depositThreshold).toBe(1000);
    expect(policyFromConfig({ depositPercent: -5 }).depositPercent).toBe(50);
  });
});
