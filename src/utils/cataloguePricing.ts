/** Rates are supplied by get_app_configuration; no release contains price tiers. */
export type QuantityPriceTier = { minQuantity: number; maxQuantity: number | null; unitPrice: number };
export type CataloguePrices = { id: string; priceUK: number | null; priceIE: number | null; priceTiersUK?: QuantityPriceTier[]; pricingGroup?: string | null };

export function shippingDrumQuantity(quantities: Record<string, number>) {
  return Number(quantities.plastic_drum || 0) + Number(quantities.metal_drum || 0);
}

export function catalogueUnitPrice(item: CataloguePrices | undefined, country: string, quantity = 1): number | null {
  if (!item) return null;
  if (/ireland|^ie$/i.test(country)) return item.priceIE;
  if (!item.priceTiersUK?.length) return item.priceUK;
  const qty = Math.max(1, Number(quantity) || 0);
  const tier = item.priceTiersUK.find(row => qty >= row.minQuantity && (row.maxQuantity == null || qty <= row.maxQuantity));
  return tier && Number.isFinite(Number(tier.unitPrice)) && Number(tier.unitPrice) >= 0 ? Number(tier.unitPrice) : null;
}

export function cataloguePriceTiers(item: CataloguePrices | undefined, country: string): QuantityPriceTier[] {
  if (!item) return [];
  if (!/ireland|^ie$/i.test(country) && item.priceTiersUK?.length) return item.priceTiersUK;
  const price = catalogueUnitPrice(item, country);
  return price == null ? [] : [{ minQuantity: 1, maxQuantity: null, unitPrice: price }];
}

export function quantityTierLabel(tier: QuantityPriceTier) {
  return tier.minQuantity === tier.maxQuantity ? `${tier.minQuantity} drum${tier.minQuantity === 1 ? '' : 's'}`
    : tier.maxQuantity == null ? `${tier.minQuantity}+ drums` : `${tier.minQuantity}–${tier.maxQuantity} drums`;
}

export function cataloguePriceSummary(item: CataloguePrices | undefined, country: string) {
  const symbol = /ireland|^ie$/i.test(country) ? '€' : '£';
  return cataloguePriceTiers(item, country).map(tier => `${quantityTierLabel(tier)}: ${symbol}${tier.unitPrice} each`).join('; ');
}
