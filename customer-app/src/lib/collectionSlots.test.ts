import { describe, expect, it, vi } from 'vitest';
vi.mock('./supabase', () => ({ supabase: {} }));
vi.mock('../../../staff-app/src/lib/supabase', () => ({ supabase: {} }));
import { slotState as customerState } from './collectionSlots';
import { slotState as staffState } from '../../../staff-app/src/lib/collectionSlots';

describe('collection acceptance across apps', () => {
  for (const [name, state] of [['staff', staffState]] as const) {
    it(`${name} invalidates agreement after a new dispatch window or availability change`, () => {
      const slot: any = { requested_at: '2026-10-01T08:00:00Z', requested_start: '09:00', requested_end: '11:00', requested_flexible: false,
        dispatch_start: '13:00', dispatch_end: '15:00', dispatch_set_at: '2026-10-02T08:00:00Z', customer_accepted_at: '2026-10-02T09:00:00Z' };
      expect(state(slot)).toBe('scheduled');
      expect(state({ ...slot, dispatch_set_at: '2026-10-02T10:00:00Z' })).toBe('dispatch_moved_untold');
      expect(state({ ...slot, requested_at: '2026-10-02T10:00:00Z' })).toBe('customer_moved');
    });
  }
});

it('customer sees the planned window without being asked for a preference',()=>{expect(customerState(null)).toBe('customer_confirmed');expect(customerState({dispatch_start:'13:00',dispatch_end:'15:00'} as any)).toBe('scheduled');});
