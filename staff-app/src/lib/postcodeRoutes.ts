import { postcodeRoute, collectionPostcodeRoute, irelandPostcodeCoverage, type PostcodeCoverage } from '../../../src/utils/postcodeRoute';
import { supabase } from './supabase';

/** UK collection routes use postcode prefixes; Ireland uses configured cities. */

export type RouteMatch = {
  route: string;
  /** The postcode prefix that matched, for showing staff *why*. */
  matchedOn: string;
};

type Coverage = {
  routes: Array<{ route: string; prefixes?: string[] }>;
  restrictedPrefixes?: string[];
};

let ukPrefixes: Array<{ prefix: string; route: string }> = [];
let irishCoverage: PostcodeCoverage = {};
let restricted: string[] = [];
let loadedAt = 0;

const CACHE_MS = 5 * 60 * 1000;

/** Uppercase, no spaces — the shape prefixes are stored in. */
export const normalisePostcode = (value: string | null | undefined) =>
  String(value ?? '').toUpperCase().replace(/\s+/g, '');

export async function loadRouteCoverage(force = false): Promise<void> {
  if (!force && ukPrefixes.length && Date.now() - loadedAt < CACHE_MS) return;

  const { data: config, error } = await supabase.rpc('get_app_configuration');
  if (error) throw error;
  irishCoverage = irelandPostcodeCoverage((config as any)?.configuration?.route_templates);

  const coverage: Coverage = ((config as any)?.configuration?.uk_route_coverage) || { routes: [] };
  restricted = (coverage.restrictedPrefixes || []).map((p) => String(p).toUpperCase());

  ukPrefixes = [];
  for (const row of coverage.routes || []) {
    for (const prefix of row.prefixes || []) {
      const key = String(prefix).toUpperCase().trim();
      if (key) ukPrefixes.push({ prefix: key, route: row.route });
    }
  }
  // Longest prefix first: "BT" must beat "B" for a Belfast postcode.
  ukPrefixes.sort((a, b) => b.prefix.length - a.prefix.length);

  loadedAt = Date.now();
}

/**
 * The route for a UK postcode, or null when we do not collect there.
 *
 * A restricted prefix returns null rather than a route: those are areas the
 * business has decided not to serve, and quietly assigning one a round would
 * put a stop on a driver's day that nobody intends to drive.
 */
export function routeForPostcode(postcode: string | null | undefined): RouteMatch | null {
  const hit = postcodeRoute(postcode, { routes: ukPrefixes.map(row => ({ route: row.route, prefixes: [row.prefix] })), restrictedPrefixes: restricted });
  return hit.route ? { route: hit.route, matchedOn: hit.matchedOn || '' } : null;
}

/** Full address is kept for the driver; country selects postcode/city routing. */
export function routeForAddress(input: {
  postcode?: string | null;
  city?: string | null;
  country?: string | null;
}): RouteMatch | null {
  const hit = collectionPostcodeRoute(input.postcode, input.country, { routes: ukPrefixes.map(row => ({route: row.route, prefixes:[row.prefix]})), restrictedPrefixes: restricted }, irishCoverage, input.city);
  return hit.route ? {route: hit.route, matchedOn: hit.matchedOn || ''} : null;
}
