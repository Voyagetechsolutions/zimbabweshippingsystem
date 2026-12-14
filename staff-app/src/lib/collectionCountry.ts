/** Business regions. An explicit country always wins over address/route hints. */
export function collectionCountry(country?: string | null): 'Ireland' | 'UK' | null {
  const value = String(country || '').trim().toLowerCase();
  if (['ireland', 'republic of ireland', 'northern ireland', 'eire', 'éire', 'ie'].includes(value)) return 'Ireland';
  if (['uk', 'gb', 'united kingdom', 'england', 'scotland', 'wales', 'great britain', 'britain'].includes(value)) return 'UK';
  return null;
}

export function collectionIsIrish(country?: string | null, postcode?: string | null, irishRoute = false) {
  const explicit = collectionCountry(country);
  if (explicit) return explicit === 'Ireland';
  return irishRoute || /^[AC-FHKNPRTV-Y]\d{2}\s?[0-9AC-FHKNPRTV-Y]{4}$/i.test(String(postcode || '').trim());
}
