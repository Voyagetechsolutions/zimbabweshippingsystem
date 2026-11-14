import { describe, expect, it, vi } from 'vitest';
vi.mock('./supabase', () => ({ supabase: {} }));
import { collectionCountry, drumPurchaseFee } from '../../../src/utils/bookingRules';
import { draftLines, EMPTY_DRAFT } from './booking';
import { pickNextCollection } from './collectionSchedule';

describe('Ireland booking prices and routes', () => {
  const fees = { metalDrumPurchase: 40, plasticDrumPurchase: 50, doorDeliveryPerAddress: 25,
    doorDeliveryIreland: 35, metalDrumPurchaseIreland: 60, plasticDrumPurchaseIreland: 60 };
  it('uses Ireland for stored country codes and labels', () => {
    for (const value of ['Ireland', ' ireland ', 'IE', 'IRL', 'Republic of Ireland', 'Éire']) expect(collectionCountry(value)).toBe('Ireland');
    expect(collectionCountry('United Kingdom')).toBe('United Kingdom');
  });
  for (const type of ['metal', 'plastic'] as const) {
    it(`prices two purchased ${type} drums and one Irish delivery address at €155`, () => {
      const draft = { ...EMPTY_DRAFT, country: 'Ireland' as const, purchaseDrums: { type, quantity: 2 },
        recipient: { name: 'Receiver', phone: '', address: '1 Street', city: 'Harare' } };
      const result = draftLines(draft, { fees, catalogue: [] } as any);
      expect(result.symbol).toBe('€');
      expect(result.estimate).toBe(155);
      expect(result.lines.map(l=>l.unit)).toEqual([60, 35]);
      expect(draftLines(draft, { fees, catalogue: [] } as any, 'self_collection').estimate).toBe(120);
    });
  }
  it('retains UK purchase prices', () => {
    expect(drumPurchaseFee('United Kingdom','metal',fees)).toBe(40);
    expect(drumPurchaseFee('United Kingdom','plastic',fees)).toBe(50);
  });
  it('never sends an Irish customer to the earlier UK collection', () => {
    const rows = [
      {route:'UK',country:'United Kingdom',pickup_date:'2099-01-01'},
      {route:'Dublin',country:'Ireland',pickup_date:'2099-02-01'},
    ];
    expect(pickNextCollection(rows,{country:'IE'})?.route).toBe('Dublin');
    expect(pickNextCollection(rows.slice(0,1),{country:'Ireland'})).toBeNull();
  });
});
