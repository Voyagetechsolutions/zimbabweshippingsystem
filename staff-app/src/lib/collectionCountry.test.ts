import {describe,expect,it} from 'vitest';
import {collectionIsIrish} from './collectionCountry';
describe('collection business country',()=>{
 it('keeps explicit UK bookings in UK despite an Eircode or Irish route hint',()=>{
  expect(collectionIsIrish('England','A91RW59',true)).toBe(false);
  expect(collectionIsIrish('United Kingdom','A91RW59')).toBe(false);
 });
 it('uses explicit Ireland regardless of address hints and follows the business Northern Ireland grouping',()=>{
  expect(collectionIsIrish(' Ireland ','NN1 1AA')).toBe(true);
  expect(collectionIsIrish('Northern Ireland','BT1 1AA')).toBe(true);
 });
 it('uses hints only when no country is recognized',()=>{
  expect(collectionIsIrish('', 'A91RW59')).toBe(true);
  expect(collectionIsIrish('', '', true)).toBe(true);
  expect(collectionIsIrish('', 'NN1 1AA')).toBe(false);
 });
});
