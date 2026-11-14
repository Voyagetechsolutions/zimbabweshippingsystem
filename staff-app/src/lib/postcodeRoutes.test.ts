import { expect, it, vi } from 'vitest';
import { loadRouteCoverage, routeForPostcode, routeForAddress } from './postcodeRoutes';
vi.mock('./supabase', () => ({ supabase: {
 rpc: async () => ({ data: { configuration: { route_templates:{ireland:[{route:'DUBLIN CITY',cities:['Dublin']},{route:'CORK',cities:['Cork']}]}, uk_route_coverage: { routes: [{ route: 'LONDON ROUTE', prefixes: ['N'] },{ route: 'NORTHAMPTON ROUTE', prefixes: ['NN'] }] } } } }),
 from: () => ({ select: () => ({ limit: async () => ({ data: [] }) }) }),
} }));
it('staff uses the postcode map and does not confuse N with NN or NR', async () => {
 await loadRouteCoverage(true);
 expect(routeForPostcode('NN17 1AA')?.route).toBe('NORTHAMPTON ROUTE');
 expect(routeForPostcode('NR1 1AA')).toBeNull();
});

it('staff never uses the town to resolve an unknown postcode', async () => {
 await loadRouteCoverage(true);
 expect(routeForAddress({postcode:'ZZ1 1AA',city:'London',country:'England'})).toBeNull();
 expect(routeForAddress({postcode:'D01 XY12',city:'Unknown',country:'Ireland'})).toBeNull();
});

it('staff matches Ireland by city with no Eircode and ignores a conflicting Eircode', async()=>{
 await loadRouteCoverage(true);
 expect(routeForAddress({postcode:'',city:'Dublin',country:'Ireland'})?.route).toBe('DUBLIN CITY');
 expect(routeForAddress({postcode:'D01 XY12',city:'Cork',country:'Ireland'})?.route).toBe('CORK');
});
