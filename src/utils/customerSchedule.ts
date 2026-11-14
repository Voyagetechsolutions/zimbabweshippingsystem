import {parseCollectionDate} from './collectionDate';
export function localDay(date=new Date()){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}
/** Preserve every published collection date; retain route records awaiting a new date. */
export function customerScheduleRows<T extends {id:string;pickup_date:string}>(schedules:T[],dates:Array<{id:string;schedule_id:string;pickup_on:string}>,today=localDay()):T[]{
 const byId=new Map(schedules.map(r=>[r.id,r]));const covered=new Set(dates.map(d=>d.schedule_id));
 return [...dates.filter(d=>byId.has(d.schedule_id)).map(d=>({...byId.get(d.schedule_id)!,id:d.id,pickup_date:d.pickup_on})),...schedules.filter(r=>!covered.has(r.id)).map(r=>{const parsed=parseCollectionDate(r.pickup_date);return parsed&&localDay(parsed)<today?{...r,pickup_date:'Next collection date to be confirmed'}:r;})];
}
