import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configurePostcodeCoverage, scheduleMatchesPostcode } from './postcode';
import { pickNextCollection } from './collectionSchedule';
vi.mock('./supabase', () => ({ supabase: {} }));
const config = { restrictedPrefixes: ['EX'], routes: [{ route: 'NORTHAMPTON ROUTE', prefixes: ['NN'] }, { route: 'NOTTINGHAM ROUTE', prefixes: ['NG'] }] };
const schedules = [
 { id: 'nottingham', route: 'NOTTINGHAM ROUTE', country: 'England', areas: ['Corby'], pickup_date: '2099-10-20' },
 { id: 'northampton', route: 'NORTHAMPTON ROUTE', country: 'England', areas: ['Kettering'], pickup_date: '2099-10-22' },
];
beforeEach(() => configurePostcodeCoverage(config));
describe('customer postcode collection consistency', () => {
  it('rejects the town-matched Nottingham date for Corby with an NN postcode', () => {
    expect(scheduleMatchesPostcode(['Corby'], 'NN17 1AA', 'Corby', 'England', 'NOTTINGHAM ROUTE')).toBe(false);
    expect(scheduleMatchesPostcode(['Kettering'], 'NN17 1AA', 'Corby', 'England', 'NORTHAMPTON ROUTE')).toBe(true);
  });
  it('selects the postcode route even when a conflicting town route has an earlier date', () => {
    const choice = pickNextCollection(schedules, { postcode: 'NN17 1AA', city: 'Corby', country: 'England' });
    expect(choice?.route).toBe('NORTHAMPTON ROUTE'); expect(choice?.isMyArea).toBe(true);
  });
  it('rejects restricted postcodes even when a town matches', () => {
    expect(scheduleMatchesPostcode(['Corby'], 'EX1 1AA', 'Corby', 'England', 'NOTTINGHAM ROUTE')).toBe(false);
  });
  it('does not guess an Irish city without configured city coverage', () => {
    expect(scheduleMatchesPostcode(['Dublin'], 'D01 XY12', 'Dublin', 'Ireland', 'DUBLIN CITY')).toBe(false);
  });
  it('does not use a town, area or partial postcode when no route is configured', () => {
    for (const code of ['', 'ZZ1 1AA', 'NR1 1AA']) expect(scheduleMatchesPostcode(['Corby'], code, 'Corby', 'England', 'NOTTINGHAM ROUTE')).toBe(false);
    expect(pickNextCollection(schedules, {postcode:'ZZ1 1AA',city:'Corby',country:'England'})).toBeNull();
  });
  it('matches configured Ireland cities without any postcode and ignores conflicting Eircodes', () => {
    configurePostcodeCoverage(config,{routes:[{route:'DUBLIN CITY',cities:['Dublin']},{route:'CORK',cities:['Cork']}]});
    expect(scheduleMatchesPostcode([], '', 'Dublin','Ireland','DUBLIN CITY')).toBe(true);
    expect(scheduleMatchesPostcode([], 'D01 XY12','Cork','Ireland','CORK')).toBe(true);
    expect(scheduleMatchesPostcode([], 'T12 XY12','Dublin','Ireland','CORK')).toBe(false);
    expect(pickNextCollection([{id:'dublin',route:'DUBLIN CITY',country:'Ireland',pickup_date:'2099-11-04'}],{country:'Ireland',city:'Dublin',postcode:''})?.route).toBe('DUBLIN CITY');
  });
});
