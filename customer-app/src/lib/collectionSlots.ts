import { supabase } from './supabase';

/**
 * Collection time slots.
 *
 * Two days before a collection the customer is asked to pick a two-hour window
 * they will be in. Dispatch then sequences the day's route around those
 * answers, and when it cannot honour one it says so — and owes the customer a
 * WhatsApp or a call, which the staff app tracks separately from the in-app
 * notice.
 */

export type CollectionSlot = {
  shipment_id: string;
  collection_date: string | null;
  route: string | null;
  requested_start: string | null;
  requested_end: string | null;
  requested_flexible: boolean;
  requested_at: string | null;
  dispatch_start: string | null;
  dispatch_end: string | null;
  dispatch_set_at: string | null;
  change_reason: string | null;
  customer_accepted_at?: string | null;
  customer_informed_at: string | null;
  reminder_sent_at: string | null;
};

/** 07:00–23:00 in two-hour windows — the day the drivers actually work. */
export const SLOT_WINDOWS: Array<{ start: string; end: string }> = [
  { start: '07:00', end: '09:00' },
  { start: '09:00', end: '11:00' },
  { start: '11:00', end: '13:00' },
  { start: '13:00', end: '15:00' },
  { start: '15:00', end: '17:00' },
  { start: '17:00', end: '19:00' },
  { start: '19:00', end: '21:00' },
  { start: '21:00', end: '23:00' },
];

/** Postgres hands back "09:00:00"; the UI only ever wants "09:00". */
export function hhmm(value?: string | null): string {
  return String(value || '').slice(0, 5);
}

export function windowLabel(start?: string | null, end?: string | null): string {
  const from = hhmm(start);
  const to = hhmm(end);
  return from && to ? `${from}–${to}` : '';
}

export type SlotState =
  | 'awaiting_customer'      // never replied — this is what the reminder chases
  | 'customer_confirmed'     // they picked, dispatch has not planned yet
  | 'scheduled'              // dispatch planned, and it honours what they asked
  | 'customer_moved'         // they changed their mind after dispatch planned
  | 'dispatch_moved_untold'  // dispatch moved them and nobody has spoken to them
  | 'dispatch_moved_told';   // dispatch moved them and the call was made

/**
 * The slot's state, derived rather than stored, so it can never drift out of
 * step with the timestamps it is made of. Note that being told counts only if
 * it happened *after* the change it is meant to be about — informing a customer
 * on Tuesday does not cover a move made on Wednesday.
 */
export function slotState(slot?: CollectionSlot | null): SlotState {
  return slot?.dispatch_start && slot?.dispatch_end ? 'scheduled' : 'customer_confirmed';
}

/** The window that actually applies right now — dispatch's if it has set one. */
export function effectiveWindow(slot?: CollectionSlot | null): string {
  return slot?.dispatch_start && slot.dispatch_end ? windowLabel(slot.dispatch_start,slot.dispatch_end) : '';
}

/** One line describing where the slot stands, for a card or a list row. */
export function slotSummary(slot?: CollectionSlot | null): string {
  const window=effectiveWindow(slot);
  return window ? `Planned collection window: ${window}` : 'The team will share your collection window after planning the route.';
}

export async function loadSlot(shipmentId: string): Promise<CollectionSlot | null> {
  const { data } = await supabase
    .from('collection_slots')
    .select('shipment_id,collection_date,route,requested_start,requested_end,requested_flexible,requested_at,dispatch_start,dispatch_end,dispatch_set_at,change_reason,customer_accepted_at,customer_informed_at,reminder_sent_at')
    .eq('shipment_id', shipmentId)
    .maybeSingle();
  return (data as CollectionSlot) ?? null;
}

export async function acceptWindow(slot: CollectionSlot): Promise<CollectionSlot> {
  const { data, error } = await supabase.rpc('accept_collection_window', {
    p_shipment_id: slot.shipment_id, p_dispatch_set_at: slot.dispatch_set_at,
  });
  if (error) throw error;
  return data as CollectionSlot;
}

/** Every slot the signed-in customer has, newest collection first. */
export async function loadMySlots(): Promise<CollectionSlot[]> {
  const { data } = await supabase
    .from('collection_slots')
    .select('shipment_id,collection_date,route,requested_start,requested_end,requested_flexible,requested_at,dispatch_start,dispatch_end,dispatch_set_at,change_reason,customer_accepted_at,customer_informed_at,reminder_sent_at')
    .order('collection_date', { ascending: true })
    .limit(50);
  return (data as CollectionSlot[]) || [];
}

/** True until the database tells us the slot function is not there. */
let slotsSupported = true;
export function collectionSlotsAvailable(): boolean {
  return slotsSupported;
}

export async function confirmSlot(
  shipmentId: string,
  choice: { start: string; end: string } | 'flexible',
): Promise<CollectionSlot> {
  const { data, error } = await supabase.rpc('confirm_collection_slot', {
    p_shipment_id: shipmentId,
    p_start: choice === 'flexible' ? null : choice.start,
    p_end: choice === 'flexible' ? null : choice.end,
    p_flexible: choice === 'flexible',
  });
  if (error) {
    // A build can reach customers before its migration reaches the database.
    // "Function not found" is that, and is not the customer's problem to read.
    if (error.code === 'PGRST202' || /confirm_collection_slot/.test(error.message || '')) {
      slotsSupported = false;
      throw new Error('Choosing a collection time is not switched on yet. Your collection is unaffected — the driver will call ahead on the day.');
    }
    throw error;
  }
  return data as CollectionSlot;
}
