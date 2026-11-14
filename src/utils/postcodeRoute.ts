export type PostcodeCoverage = {
  routes?: Array<{ route: string; prefixes?: string[]; cities?: string[] }>;
  restrictedPrefixes?: string[];
};
export const routeKey = (value?: string | null) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/ROUTE$/, '');

/** Ireland uses configured collection cities; retain the export for existing callers. */
export function irelandPostcodeCoverage(templates?: { ireland?: Array<{ route: string; cities?: string[]; postcodes?: string[] }> }): PostcodeCoverage {
  return { routes: (templates?.ireland || []).map(row => ({ route: row.route, cities: row.cities || [] })) };
}

export const collectionCityKey = (value?: string | null) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** UK routes use postcodes. Ireland (including its Belfast service) uses the city. */
export function collectionPostcodeRoute(postcode: string | null | undefined, country: string | null | undefined, uk: PostcodeCoverage, ireland: PostcodeCoverage = {}, city?: string | null) {
  if (!/ireland|^é?eire$/i.test(String(country || '').trim())) return postcodeRoute(postcode, uk);
  const key = collectionCityKey(city);
  const hits = key ? (ireland.routes || []).filter(row => (row.cities || []).some(name => collectionCityKey(name) === key)) : [];
  const ambiguous = new Set(hits.map(hit => routeKey(hit.route))).size > 1;
  return { route: ambiguous ? null : hits[0]?.route || null, restricted: false, ambiguous, matchedOn: hits.length ? String(city).trim() : null };
}

/** Postcode coverage wins over a conflicting town name; longest explicit district wins. */
export function postcodeRoute(postcode: string | null | undefined, coverage: PostcodeCoverage) {
  const code = String(postcode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const area = code.match(/^[A-Z]{1,2}/)?.[0] || '';
  const outward = code.match(/^(.+)\d[A-Z]{2}$/)?.[1] || code;
  const matches = (raw: string) => {
    const prefix = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!prefix) return false;
    if (/^[A-Z]+$/.test(prefix)) return prefix === area;
    return outward.startsWith(prefix) && !/\d/.test(outward.charAt(prefix.length));
  };
  const restricted = (coverage.restrictedPrefixes || []).some(matches);
  const hits = (coverage.routes || []).flatMap(row => (row.prefixes || []).filter(matches).map(prefix => ({ route: row.route, prefix })));
  hits.sort((a, b) => b.prefix.length - a.prefix.length);
  const best = hits.filter(hit => hit.prefix.length === hits[0]?.prefix.length);
  // A contradictory configuration must not silently choose whichever row came first.
  const ambiguous = new Set(best.map(hit => routeKey(hit.route))).size > 1;
  return { route: restricted || ambiguous ? null : best[0]?.route || null, restricted, ambiguous, matchedOn: best[0]?.prefix || null };
}
