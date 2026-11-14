import { describe, expect, it, vi } from 'vitest';
import { postcodeRoute, collectionPostcodeRoute } from './postcodeRoute';
import { clearRouteCache, fetchRoutesFromDatabase, getRouteForPostalCode } from './postalCodeUtils';

const config = vi.hoisted(() => ({ restrictedPrefixes: ['EX'], routes: [
  { route: 'LONDON ROUTE', prefixes: ['N'] },
  { route: 'NORTHAMPTON ROUTE', prefixes: ['NN', 'LU', 'MK'] },
  { route: 'NOTTINGHAM ROUTE', prefixes: ['NG', 'LE'] },
] }));
const schedules = vi.hoisted(() => [
  { id: 'nottingham', route: 'NOTTINGHAM ROUTE', country: 'England', areas: ['Corby'], pickup_date: '2099-10-20' },
  { id: 'northampton', route: 'NORTHAMPTON ROUTE', country: 'England', areas: ['Kettering'], pickup_date: '2099-10-22' },
]);
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: async () => ({ data: { configuration: { uk_route_coverage: config } } }),
  from: () => ({ select: () => ({ order: async () => ({ data: schedules }) }) }),
} }));
describe('postcode collection route consistency', () => {
  it('uses the same NN route in website, customer and staff coverage', async () => {
    clearRouteCache(); await fetchRoutesFromDatabase();
    expect(postcodeRoute('NN17 1AA', config).route).toBe('NORTHAMPTON ROUTE');
    expect(getRouteForPostalCode('NN17 1AA')).toBe('NORTHAMPTON ROUTE');
  });
  it('does not let the London N prefix capture an unknown two-letter postcode', () => {
    expect(postcodeRoute('NR1 1AA', config).route).toBeNull();
  });
  it('prefers an explicit district but does not confuse NN1 with NN17', () => {
    const specific = { routes: [...config.routes, { route: 'SPECIAL ROUTE', prefixes: ['NN1'] }] };
    expect(postcodeRoute('NN1 1AA', specific).route).toBe('SPECIAL ROUTE');
    expect(postcodeRoute('NN17 1AA', specific).route).toBe('NORTHAMPTON ROUTE');
  });
  it('does not silently choose a route from contradictory equal-priority configuration', () => {
    const result = postcodeRoute('NN17 1AA', { routes: [...config.routes, { route: 'OTHER ROUTE', prefixes: ['NN'] }] });
    expect(result.route).toBeNull(); expect(result.ambiguous).toBe(true);
  });
});

it('Ireland uses exact configured cities and ignores Eircodes and street names', () => {
 const ireland={routes:[{route:'DUBLIN CITY',cities:['Dublin','Sandyford']},{route:'CORK',cities:['Cork']},{route:'BELFAST',cities:['Belfast']}]};
 expect(collectionPostcodeRoute('', 'Ireland', config, ireland, ' Dublin ').route).toBe('DUBLIN CITY');
 expect(collectionPostcodeRoute('D01 XY12','Ireland',config,ireland,'Cork').route).toBe('CORK');
 expect(collectionPostcodeRoute('', 'Northern Ireland', config, ireland, 'BELFAST').route).toBe('BELFAST');
 expect(collectionPostcodeRoute('D01 XY12','Ireland',config,ireland,'Unknown').route).toBeNull();
 expect(collectionPostcodeRoute('D01 XY12','Ireland',config,ireland).route).toBeNull();
 expect(collectionPostcodeRoute('', 'Ireland', config, {routes:[...ireland.routes,{route:'OTHER',cities:['Dublin']}]}, 'Dublin').ambiguous).toBe(true);
 expect(collectionPostcodeRoute('NN17 1AA', 'England', config, ireland, 'Cork').route).toBe('NORTHAMPTON ROUTE');
});
