import { calculateInvoiceTotals } from './invoiceTotals';
/** Permanent receipts retain the driver's values after office invoice corrections. */
export function collectionEvidence(metadata: any, receipt: any) {
  if (!receipt) return metadata;
  return { ...metadata, driverCollection: {
    ...receipt.invoice_snapshot, total: calculateInvoiceTotals(receipt.invoice_snapshot).total, driverId: receipt.driver_id,
    recordedAt: receipt.created_at, bookingInvoice: receipt.booking_snapshot,
  } };
}

export function collectionPriceRows(metadata: any) {
  const snapshot = metadata?.driverCollection;
  const original = Array.isArray(snapshot?.bookingInvoice?.items) ? snapshot.bookingInvoice.items : [];
  const final = Array.isArray(snapshot?.items) ? snapshot.items : [];
  return final.map((line: any, index: number) => {
    const id = line.itemId || `booking-line-${index}`;
    const booked = original.find((item: any, i: number) => (item.itemId || `booking-line-${i}`) === id);
    return { id, description: line.description, quantity: Number(line.quantity) || 0,
      bookingPrice: booked && Number(booked.unitPrice) > 0 ? Number(booked.unitPrice) * Number(booked.quantity || 1) : null,
      collectedPrice: Math.round(Number(line.unitPrice || 0) * Number(line.quantity || 0) * 100) / 100 };
  });
}
