import { readCollectionJSON } from './collectionStorage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import type { Shipment } from './shipment';

export type LocalCollectionRecovery = { pending?: any; draft?: any; error?: string; archives?: any[] };
export type CompletedCollection = {
  id: string; completed_at: string; address: string | null; shipment_id: string;
  shipment: Shipment; runDate: string; routeName: string | null;
};

/** Inspect only this user's original local records. Never replay or delete anything. */
export async function readLocalCollectionRecovery(userId: string): Promise<Record<string, LocalCollectionRecovery>> {
  const prefixes = [`driver-collection-pending:${userId}:`, `driver_handover_draft:${userId}:`, `driver-collection-archive:${userId}:`];
  const keys = (await AsyncStorage.getAllKeys()).filter(key => prefixes.some(prefix => key.startsWith(prefix)));
  const rows = keys.length ? await AsyncStorage.multiGet(keys) : [];
  const result: Record<string, LocalCollectionRecovery> = {};
  for (const [key, value] of rows) {
    const pending = key.startsWith(prefixes[0]);
    const archive=key.startsWith(prefixes[2]);
    const stopId = archive?key.slice(prefixes[2].length).split(':')[0]:key.slice(prefixes[pending?0:1].length);
    const entry = result[stopId] ||= {};
    if (!value) continue;
    try { const parsed=await readCollectionJSON(userId,key,value);if(archive)(entry.archives||=[]).push(parsed);else entry[pending?'pending':'draft']=parsed; }
    catch { entry.error = 'A local record exists but could not be read. Keep the app data intact and contact the office.'; }
  }
  return result;
}

/** Historical assigned stops remain protected by existing driver RLS. */
export async function loadCompletedCollections(userId: string): Promise<CompletedCollection[]> {
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 90);
  const runs = await supabase.from('driver_runs').select('id,run_date,route_name')
    .eq('driver_id', userId).gte('run_date', cutoff.toISOString().slice(0, 10))
    .order('run_date', { ascending: false }).limit(200);
  if (runs.error) throw runs.error;
  if (!runs.data?.length) return [];
  const byId = new Map(runs.data.map(run => [run.id, run]));
  const stops = await supabase.from('driver_run_stops')
    .select('id,run_id,shipment_id,completed_at,address,shipment:shipments(*)')
    .in('run_id', [...byId.keys()]).eq('stop_type', 'collection').eq('status', 'completed')
    .order('completed_at', { ascending: false }).limit(500);
  if (stops.error) throw stops.error;
  return ((stops.data || []) as any[]).filter(row => row.shipment).map(row => ({
    ...row, shipment: row.shipment as Shipment,
    runDate: byId.get(row.run_id)!.run_date, routeName: byId.get(row.run_id)!.route_name,
  }));
}
