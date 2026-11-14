/** UI guidance only; the database enforces ownership and delivery cutoff. */
export function receiverOnlyEdit(shipment: { status?: string | null; collection_status?: string | null; driver_status?: string | null; metadata?: any }): boolean {
  return !['', 'awaiting collection'].includes(String(shipment.collection_status || '').toLowerCase())
    || ['en_route', 'arrived', 'collected', 'completed'].includes(String(shipment.driver_status || '').toLowerCase())
    || ['collected', 'at warehouse', 'enroute to zimbabwe', 'in transit', 'zim warehouse', 'out for delivery', 'delivered'].includes(String(shipment.status || '').toLowerCase());
}

export function receiverEditClosed(shipment: { status?: string | null }): boolean {
  return ['out for delivery', 'delivered', 'cancelled'].includes(String(shipment.status || '').toLowerCase());
}
