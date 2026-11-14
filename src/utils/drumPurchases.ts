export type DrumType = 'metal' | 'plastic';
export type DrumQuantities = Record<DrumType, number>;

/** Read both the original single-type booking and the independent quantities. */
export function drumQuantities(purchase: any): DrumQuantities {
  return {
    metal: Number(purchase?.metal ?? (purchase?.type === 'metal' ? purchase.quantity : 0)) || 0,
    plastic: Number(purchase?.plastic ?? (purchase?.type === 'plastic' ? purchase.quantity : 0)) || 0,
  };
}

export function setDrumQuantity(purchase: any, type: DrumType, quantity: number): DrumQuantities {
  return { ...drumQuantities(purchase), [type]: quantity };
}

export function bookingQuantityProblem(details: any): string | null {
  const values = [...Object.values(details.items || {}), details.sealsRequested || 0, ...Object.values(drumQuantities(details.purchaseDrums))];
  return values.some(v => !Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 500)
    ? 'Use whole-number quantities from 0 to 500.' : null;
}
