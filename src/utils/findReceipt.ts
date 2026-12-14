import { supabase } from '@/integrations/supabase/client';

export async function findReceipt(id: string) {
  const result = await supabase.from('receipts').select('*, shipments(*)').eq('id', id).maybeSingle();
  if (result.data) return { data: result.data, error: null };
  const guest = await supabase.rpc('guest_receipt_by_id' as never, { p_id: id } as never);
  return { data: (guest.data || null) as any, error: guest.error || result.error };
}
