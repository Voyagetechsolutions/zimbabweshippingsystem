import {addressMatchesCountry} from '../../../src/utils/bookingEntry';
import { postcodeRoute, collectionPostcodeRoute, routeKey, type PostcodeCoverage } from '../../../src/utils/postcodeRoute';
import { collectionCountry } from '../../../src/utils/bookingRules';
export function normalizePostcode(value?:string|null){return(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'')}
export function outwardCode(value?:string|null){const clean=normalizePostcode(value);return clean.length>4?clean.slice(0,-3):clean}

let UK_ROUTE_PREFIXES: Record<string, string[]> = {};
let IRISH_COVERAGE: PostcodeCoverage = {};
let RESTRICTED_UK_PREFIXES = new Set<string>();

export function configurePostcodeCoverage(config: { restrictedPrefixes?: string[]; routes?: Array<{ route: string; prefixes: string[] }> }, ireland: PostcodeCoverage = {}) {
  IRISH_COVERAGE = ireland;
  UK_ROUTE_PREFIXES = Object.fromEntries((config.routes || []).map((row) => [row.route, row.prefixes || []]));
  RESTRICTED_UK_PREFIXES = new Set(config.restrictedPrefixes || []);
}

function postcodePrefix(value?: string | null) {
  return (outwardCode(value).match(/^[A-Z]+/) || [''])[0];
}

export function routeForUkPostcode(postcode?: string | null): { route: string | null; restricted: boolean } {
  const match = postcodeRoute(postcode, { routes: Object.entries(UK_ROUTE_PREFIXES).map(([route, prefixes]) => ({ route, prefixes })), restrictedPrefixes: [...RESTRICTED_UK_PREFIXES] });
  return { route: match.route, restricted: match.restricted || match.ambiguous };
}

export function routeForCollectionPostcode(postcode?: string | null, country?: string | null, city?: string | null) {
  return collectionPostcodeRoute(postcode, country, { routes: Object.entries(UK_ROUTE_PREFIXES).map(([route,prefixes]) => ({route,prefixes})), restrictedPrefixes: [...RESTRICTED_UK_PREFIXES] }, IRISH_COVERAGE, city);
}

/** City selects Ireland routes; schedule areas never override UK postcode mapping. */
export function scheduleMatchesPostcode(_areas:any,postcode?:string|null,city?:string|null,country?:string|null,route?:string|null){
  const assigned = routeForCollectionPostcode(postcode, country, city);
  return Boolean(assigned.route && route && routeKey(assigned.route) === routeKey(route));
}

// Resolve a full UK postcode to its town/district names via postcodes.io
// (free, no key). Returns candidate names to match against schedule areas.
export async function lookupUkPostcode(postcode:string):Promise<{city:string;candidates:string[];latitude:number|null;longitude:number|null}|null>{
  const clean=normalizePostcode(postcode);
  if(clean.length<5)return null;
  try{
    const res=await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(clean)}`);
    if(!res.ok)return null;
    const json=await res.json();
    const r=json?.result;
    if(!r)return null;
    const candidates=[r.admin_district,r.admin_ward,r.region,r.admin_county,r.parish]
      .filter((v:unknown):v is string=>typeof v==='string'&&v.length>2);
    return{
      city:r.admin_district||r.region||'',
      candidates,
      latitude:typeof r.latitude==='number'?r.latitude:null,
      longitude:typeof r.longitude==='number'?r.longitude:null,
    };
  }catch{return null;}
}

/** Format for display: LU11AA -> LU1 1AA. */
export function prettyPostcode(value?:string|null){
  const clean=normalizePostcode(value);
  if(clean.length<5)return clean;
  return `${clean.slice(0,-3)} ${clean.slice(-3)}`;
}

/** Valid completions for a partial postcode (postcodes.io, free, no key). */
export async function autocompletePostcode(partial:string,limit=6):Promise<string[]>{
  const clean=normalizePostcode(partial);
  if(clean.length<2)return[];
  try{
    const res=await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(clean)}/autocomplete?limit=${limit}`);
    if(!res.ok)return[];
    const json=await res.json();
    return Array.isArray(json?.result)?json.result:[];
  }catch{return[];}
}

export type Coverage={status:'covered'|'needs_confirmation'|'not_covered'|'unknown';route:string|null;message:string};

/**
 * Whether we collect from a postcode. `routeForUkPostcode` reports "restricted"
 * and "no route" separately; booking needs to treat those differently — the
 * first is a no, the second just needs the office to confirm.
 */
export function coverageForUkPostcode(postcode?:string|null):Coverage{
  const clean=normalizePostcode(postcode);
  if(clean.length<2)return{status:'unknown',route:null,message:''};
  const {route,restricted}=routeForUkPostcode(clean);
  if(restricted){
    return{
      status:'not_covered',
      route:null,
      message:'We don’t run a collection route to this postcode. Message us on WhatsApp and we’ll point you at the nearest area we cover.',
    };
  }
  if(route){
    return{status:'covered',route,message:`On our ${route.replace(' ROUTE','')} collection route.`};
  }
  return{
    status:'needs_confirmation',
    route:null,
    message:'No published route covers this postcode yet — you can still book and our team will confirm your collection.',
  };
}

export type AddressSuggestion={label:string;line1:string;town:string;postcode:string};

/**
 * Street-level address suggestions across GB and Ireland from Photon (OSM,
 * free, no key). Biased to the resolved postcode so "24 King" finds the King
 * Street in the customer's own town. Suggestions are a shortcut only — typing
 * the address by hand always works.
 */
export async function searchAddresses(
  query:string,
  near?:{latitude:number;longitude:number}|null,
  limit=6,
  country?:string,
):Promise<AddressSuggestion[]>{
  const trimmed=query.trim();
  if(trimmed.length<3)return[];
  const params=new URLSearchParams({q:trimmed,limit:String(limit),lang:'en'});
  if(near){params.set('lat',String(near.latitude));params.set('lon',String(near.longitude));}
  try{
    const res=await fetch(`https://photon.komoot.io/api/?${params.toString()}`);
    if(!res.ok)return[];
    const json=await res.json();
    const features=Array.isArray(json?.features)?json.features:[];
    const out:AddressSuggestion[]=[];
    for(const f of features){
      const p=f?.properties||{};
      // Only GB and Ireland are serviceable collection origins.
      if(p.countrycode&&!['GB','IE'].includes(String(p.countrycode).toUpperCase()))continue;
      if(!addressMatchesCountry(country,p.countrycode,p.postcode))continue;
      const line1=[p.housenumber,p.street||p.name].filter(Boolean).join(' ').trim();
      if(!line1)continue;
      const town=p.city||p.town||p.village||p.district||p.county||'';
      const label=[line1,town,p.postcode].filter(Boolean).join(', ');
      if(out.some((s)=>s.label===label))continue;
      out.push({label,line1,town,postcode:p.postcode?prettyPostcode(p.postcode):''});
    }
    return out;
  }catch{return[];}
}
