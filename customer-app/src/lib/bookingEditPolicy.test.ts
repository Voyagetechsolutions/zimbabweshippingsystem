import { describe, expect, it } from 'vitest';
import { receiverEditClosed, receiverOnlyEdit } from './bookingEditPolicy';

describe('booking edit guidance', () => {
  it('keeps full editing available before collection, including confirmed bookings', () => {
    expect(receiverOnlyEdit({ status: 'Pending' })).toBe(false);
    expect(receiverOnlyEdit({ metadata: { confirmation: { confirmedAt: 'today' } } })).toBe(false);
    expect(receiverOnlyEdit({ collection_status: 'Collected' })).toBe(true);
    expect(receiverOnlyEdit({ driver_status: 'en_route' })).toBe(true);
    expect(receiverOnlyEdit({ status: 'In Transit' })).toBe(true);
  });
  it('closes receiver editing at delivery or cancellation, not collection', () => {
    expect(receiverEditClosed({ status: 'Collected' })).toBe(false);
    for (const status of ['Out for Delivery', 'Delivered', 'Cancelled']) expect(receiverEditClosed({ status })).toBe(true);
  });
});
