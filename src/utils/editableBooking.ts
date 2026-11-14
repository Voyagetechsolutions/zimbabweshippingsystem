/** Recover editable quantities for bookings made before bookingDraft was stored. */
export function editableBooking(
  meta: any,
  catalogue: Array<{ id: string; label: string }>,
) {
  const saved = meta.bookingDraft || {};
  const issued = Boolean(meta.invoice?.invoiceNumber);
  const quantity = (label: string) => (meta.invoice?.items || []).filter((l: any) => String(l.description || l.item || '').trim().toLowerCase() === label.toLowerCase()).reduce((n: number, l: any) => n + Number(l.quantity || 0), 0);
  const items: Record<string, number> = {};
  for (const c of catalogue) {
    items[c.id] = Number(
      (issued ? quantity(c.label) : saved.items?.[c.id]) ??
        (meta.invoice?.items || [])
          .filter((l: any) => l.description === c.label || l.item === c.label)
          .reduce((sum: number, l: any) => sum + Number(l.quantity || 0), 0),
    );
  }
  return {
    ...saved,
    items,
    sealsRequested: Number(
      (issued ? quantity('Metal coded seal') : saved.sealsRequested) ??
        (meta.invoice?.items || []).find(
          (l: any) => l.description === "Metal coded seal",
        )?.quantity ??
        0,
    ),
    purchaseDrums: (!issued && (saved.purchaseDrums ?? meta.purchasedDrums)) || {
      metal: (meta.invoice?.items || []).filter((l: any) => String(l.description||l.item||'').trim().toLowerCase() === 'metal drum purchased from us').reduce((n: number, l: any) => n + Number(l.quantity || 0), 0),
      plastic: (meta.invoice?.items || []).filter((l: any) => String(l.description||l.item||'').trim().toLowerCase() === 'plastic barrel purchased from us').reduce((n: number, l: any) => n + Number(l.quantity || 0), 0),
    },
    goodsDescription:
      saved.goodsDescription ||
      meta.shipment?.description ||
      meta.shipmentDetails?.description ||
      "",
    deliveryMethod:
      saved.deliveryMethod ||
      meta.deliveryMethod ||
      (meta.pricing?.doorDelivery === false ? "self_collection" : "door"),
    deliveryAddressIds: saved.deliveryAddressIds || [],
  };
}
