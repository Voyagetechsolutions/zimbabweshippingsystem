export function localDay(now = new Date()): string {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function rescheduleDateProblem(value: string | undefined, previous?: string, today = localDay()): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Choose a new collection date.';
  const date = new Date(`${value}T12:00:00`);
  if (!Number.isFinite(date.getTime()) || localDay(date) !== value) return 'Choose a valid collection date.';
  if (value < today) return 'Choose today or a future date.';
  if (value === previous) return 'Choose a different date from the original run.';
  return null;
}

// A destination in Zimbabwe does not prove that goods have arrived there.
// Require the warehouse/location marker or an explicit Zimbabwe arrival status.
export function readyForZimbabweDelivery(s: { status?: string | null; metadata?: any }): boolean {
  const status = String(s.status || '').trim().toLowerCase();
  if (['zim warehouse', 'in zimbabwe', 'out for delivery', 'ready for delivery'].includes(status)) return true;
  const location = String(s.metadata?.warehouse?.country || s.metadata?.warehouse?.location || s.metadata?.currentLocation || s.metadata?.current_location || '').trim().toLowerCase();
  return status === 'at warehouse' && ['zw', 'zim', 'zimbabwe'].includes(location);
}

export function deliveryRecipient(s: { metadata?: any }) {
  return s.metadata?.recipientDetails || s.metadata?.recipient || s.metadata?.receiver || {};
}
export function deliveryCustomerName(s: { metadata?: any }) {
  const r = deliveryRecipient(s);
  return r.name || [r.firstName, r.lastName].filter(Boolean).join(' ') || 'Delivery recipient';
}
export function deliveryDestination(s: { metadata?: any; destination?: string | null }) {
  const r = deliveryRecipient(s);
  return [r.address, r.city, r.postcode || r.postalCode].filter(Boolean).join(', ') || s.destination || '';
}
export function latestProof<T extends { proof_type: string }>(proofs: T[], type: string): T | undefined {
  // Queries return newest first; select only the requested type.
  return proofs.find((proof) => proof.proof_type === type);
}
