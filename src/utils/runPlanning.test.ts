import { describe, expect, it } from 'vitest';
import { latestProof, readyForZimbabweDelivery, rescheduleDateProblem, deliveryCustomerName, deliveryDestination } from './runPlanning';

describe('dispatch admission and rescheduling', () => {
  it('requires a real, new date today or later before making an RPC', () => {
    for (const date of [undefined, '', '2026-02-30', '2026-10-09', '2026-10-10']) {
      expect(rescheduleDateProblem(date, '2026-10-10', '2026-10-10')).toBeTruthy();
    }
    expect(rescheduleDateProblem('2026-11-15', '2026-10-10', '2026-10-10')).toBeNull();
  });
  it('does not route origin warehouse goods or transit goods as Zimbabwe deliveries', () => {
    for (const status of ['Pending', 'Collected', 'At Warehouse', 'In Transit', 'Delivered', 'Cancelled']) {
      expect(readyForZimbabweDelivery({ status, metadata: {recipient:{country:'Zimbabwe'}} })).toBe(false);
    }
    expect(readyForZimbabweDelivery({status:'Zim Warehouse'})).toBe(true);
    expect(readyForZimbabweDelivery({status:'At Warehouse',metadata:{warehouse:{country:'Zimbabwe'}}})).toBe(true);
    expect(readyForZimbabweDelivery({status:'At Warehouse',metadata:{warehouse:{country:'Ireland'}}})).toBe(false);
  });
  it('plans from the recipient rather than the origin sender', () => {
    const shipment = {metadata:{sender:{name:'Origin',address:'Dublin'},recipientDetails:{firstName:'Recipient',lastName:'One',address:'Road 1',city:'Harare'}}};
    expect(deliveryCustomerName(shipment)).toBe('Recipient One');
    expect(deliveryDestination(shipment)).toBe('Road 1, Harare');
  });
  it('keeps seal and goods photos separate and uses the newest retake', () => {
    const photos = [{id:'new-seal',proof_type:'seal'},{id:'new-goods',proof_type:'pickup_departure'},{id:'old-seal',proof_type:'seal'},{id:'old-goods',proof_type:'pickup_departure'}];
    expect(latestProof(photos,'pickup_departure')?.id).toBe('new-goods');
    expect(latestProof(photos,'seal')?.id).toBe('new-seal');
    expect(latestProof(photos,'delivery_arrival')).toBeUndefined();
  });
});
