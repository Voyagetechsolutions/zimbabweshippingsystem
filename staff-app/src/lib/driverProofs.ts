import { supabase } from './supabase';

export interface DriverProof {
  id: string;
  proof_type: 'pickup_departure' | 'depot_arrival' | 'depot_departure' | 'delivery_arrival' | 'seal';
  storage_path: string;
  signedUrl?: string;
}

// Photo refreshes must never reload the invoice over the driver's unsaved prices.
export async function loadDriverProofs(stopId: string): Promise<DriverProof[]> {
  const { data, error } = await supabase.from('driver_proofs')
    .select('id,proof_type,storage_path').eq('stop_id', stopId)
    .is('deleted_at', null).order('captured_at', { ascending: false });
  if (error) throw error;
  return Promise.all((data || []).map(async (proof: DriverProof) => {
    const result = await supabase.storage.from('driver-proofs').createSignedUrl(proof.storage_path, 3600);
    if (result.error) throw result.error;
    return { ...proof, signedUrl:result.data?.signedUrl };
  }));
}
