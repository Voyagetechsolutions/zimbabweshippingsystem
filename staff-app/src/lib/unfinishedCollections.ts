import {supabase} from './supabase';
import {senderName} from './shipment';
import type {DriverStopParam} from '../navigation/types';
export type UnfinishedCollection={stop:DriverStopParam;runDate:string;routeName:string|null};

/** Include previous runs so an arrival never disappears merely because the day ended. */
export async function loadUnfinishedCollections(user:string):Promise<UnfinishedCollection[]> {
 const cutoff=new Date();cutoff.setDate(cutoff.getDate()-90);
 const runs=await supabase.from('driver_runs').select('id,run_date,route_name')
  .eq('driver_id',user).neq('status','cancelled').gte('run_date',cutoff.toISOString().slice(0,10))
  .order('run_date',{ascending:false}).limit(200);
 if(runs.error)throw runs.error;
 if(!runs.data?.length)return [];
 const byId=new Map(runs.data.map(run=>[run.id,run]));
 const stops=await supabase.from('driver_run_stops')
  .select('id,run_id,shipment_id,shipment:shipments(id,tracking_number,customer_reference,metadata,deleted_at)')
  .in('run_id',[...byId.keys()]).eq('stop_type','collection').eq('status','arrived').limit(500);
 if(stops.error)throw stops.error;
 return (stops.data||[]).flatMap((row:any)=>{
  const shipment=Array.isArray(row.shipment)?row.shipment[0]:row.shipment;
  const run=byId.get(row.run_id);
  if(!shipment||shipment.deleted_at||!run)return [];
  return [{stop:{id:row.id,shipmentId:row.shipment_id,kind:'collection' as const,
   customerName:senderName(shipment),trackingNumber:shipment.customer_reference||shipment.tracking_number||row.shipment_id},runDate:run.run_date,routeName:run.route_name}];
 });
}
