/** Business rules shared by browser and mobile booking forms. */
export function collectionCountry(value?: string | null): 'Ireland' | 'United Kingdom' {
  return /^(ie|irl|ireland|republic of ireland|eire|éire)$/i.test(String(value || '').trim())
    ? 'Ireland' : 'United Kingdom';
}

export function drumPurchaseFee(country: string, type: 'metal' | 'plastic', fees: {
  metalDrumPurchase?: number; plasticDrumPurchase?: number;
  metalDrumPurchaseIreland?: number; plasticDrumPurchaseIreland?: number;
}): number | null {
  if (collectionCountry(country) === 'Ireland') {
    return Number((type === 'metal' ? fees.metalDrumPurchaseIreland : fees.plasticDrumPurchaseIreland) ?? 60);
  }
  return (type === 'metal' ? fees.metalDrumPurchase : fees.plasticDrumPurchase) ?? null;
}

export function doorDeliveryFee(
  country: string,
  fees: { doorDeliveryPerAddress: number; doorDeliveryIreland?: number },
) {
  return collectionCountry(country) === 'Ireland'
    ? Number(fees.doorDeliveryIreland ?? 35)
    : Number(fees.doorDeliveryPerAddress);
}
export function bookableCatalogueItem(
  item: { id: string; label?: string },
  country: string,
) {
  return (
    item.id !== "seal" &&
    (/ireland/i.test(country) ||
      !/trunk|storage.?box/i.test(`${item.id} ${item.label || ""}`))
  );
}
