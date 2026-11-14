import React, { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { collectionPriceRows, collectionEvidence } from '@/utils/driverCollection';
import { getInvoicePaymentSummary } from '@/utils/invoiceTotals';

type ProofPhoto = { id: string; storage_path: string; proof_type: string; captured_at: string; shipment_id: string; deleted_at: string | null };
// The repository's generated schema predates driver_proofs; type this existing read explicitly.
type CollectionDatabase = { public: { Tables: { driver_proofs: { Row: ProofPhoto; Insert: Partial<ProofPhoto>; Update: Partial<ProofPhoto>; Relationships: [] } }; Views: {}; Functions: {} } };
const collectionDb = supabase as unknown as SupabaseClient<CollectionDatabase>;
export default function CollectionSyncPanel({ shipmentId }: { shipmentId: string }) {
  const [metadata, setMetadata] = useState<any>(null);
  const [receipt, setReceipt] = useState<any>(null);
  const [photos, setPhotos] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [driver, setDriver] = useState<string>('');
  const load = useCallback(async () => {
    try {
      const [shipment, proofs] = await Promise.all([
        supabase.from('shipments').select('metadata').eq('id', shipmentId).single(),
        collectionDb.from('driver_proofs').select('id,storage_path,proof_type,captured_at').eq('shipment_id', shipmentId).is('deleted_at', null).order('captured_at', {ascending:false}),
      ]);
      if (shipment.error) throw shipment.error;
      if (proofs.error) throw proofs.error;
      const meta: any = shipment.data.metadata;
      const saved = await (supabase as any).from('collection_completion_receipts').select('*').eq('shipment_id',shipmentId).order('created_at',{ascending:false}).limit(1).maybeSingle();
      if(saved.error) throw saved.error;
      setReceipt(saved.data);
      const signed = await Promise.all((proofs.data || []).map(async photo => {
        const result = await supabase.storage.from('driver-proofs').createSignedUrl(photo.storage_path, 3600);
        if (result.error) throw result.error;
        return { ...photo, url: result.data.signedUrl };
      }));
      const driverId = saved.data?.driver_id || meta?.driverCollection?.driverId;
      if (driverId) {
        const profile = await supabase.from('profiles').select('full_name').eq('id', driverId).maybeSingle();
        setDriver(profile.data?.full_name || driverId);
      }
      setMetadata(meta); setPhotos(signed); setError(null);
    } catch (e: any) { setError(e.message || 'Collection details could not be loaded.'); }
  }, [shipmentId]);
  useEffect(() => {
    void load();
    const refresh = () => { void load(); };
    const channel = supabase.channel(`web-collection:${shipmentId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shipments', filter: `id=eq.${shipmentId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_proofs', filter: `shipment_id=eq.${shipmentId}` }, refresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
    window.addEventListener('online', refresh); window.addEventListener('focus', refresh);
    const timer = setInterval(refresh, 30000);
    return () => { clearInterval(timer); window.removeEventListener('online', refresh); window.removeEventListener('focus', refresh); void supabase.removeChannel(channel); };
  }, [load, shipmentId]);
  const invoice = metadata?.invoice || {};
  const evidence = collectionEvidence(metadata,receipt);
  const collection = evidence?.driverCollection;
  const summary = getInvoicePaymentSummary(invoice);
  const money = (value: number) => `${invoice.currency || 'GBP'} ${Number(value).toFixed(2)}`;
  return <section className="space-y-3 rounded border p-4"><div className="flex justify-between"><h3 className="font-semibold">Driver collection and receipts</h3><button type="button" onClick={() => void load()} className="text-sm underline">Refresh collection</button></div>
    {error ? <p role="alert">Unable to refresh: {error}. Previously loaded details may be out of date.</p> : null}
    {collection ? <><p>{receipt ? `Permanent driver receipt: ${receipt.id}` : 'Legacy saved collection copy; later office amendments may be included.'}</p><p>Driver: {driver} · Recorded: {new Date(collection.recordedAt).toLocaleString()}</p><table className="w-full text-sm"><thead><tr><th className="text-left">Item</th><th>Booking price</th><th>Collected price</th></tr></thead><tbody>{collectionPriceRows(evidence).map((line:any) => <tr key={line.id}><td>{line.description} × {line.quantity}</td><td className="text-center">{line.bookingPrice === null ? 'Not specified' : `${collection.currency || 'GBP'} ${line.bookingPrice.toFixed(2)}`}</td><td className="text-center">{`${collection.currency || 'GBP'} ${line.collectedPrice.toFixed(2)}`}</td></tr>)}</tbody></table><p>Saved collection total: {collection.currency || 'GBP'} {Number(collection.total).toFixed(2)}</p></> : <p>No driver collection prices recorded.</p>}
    <p>Amount due: {money(summary.total)} · Received: {money(summary.paidAmount)} · Outstanding: {money(summary.balance)}</p>
    {(invoice.payments || []).map((receipt:any,index:number) => <div key={receipt.id || index} className="border-t pt-2 text-sm"><p>{receipt.currency || invoice.currency} {Number(receipt.amount).toFixed(2)} · {receipt.method || 'Not specified'} · {receipt.recordedAt ? new Date(receipt.recordedAt).toLocaleString() : receipt.date || 'Date not recorded'}</p><p>Recorded by: {receipt.recordedBy === collection?.driverId ? driver : receipt.recordedBy || 'Legacy receipt'} · Status: {receipt.status || 'Recorded'} · Reconciliation: {receipt.reconciliationStatus || 'Not recorded'}</p></div>)}
    <div className="flex flex-wrap gap-3">{photos.map(photo => <a key={photo.id} href={photo.url} target="_blank" rel="noreferrer"><img className="h-24 w-24 rounded object-cover" src={photo.url} alt={`Collection ${photo.proof_type.replace(/_/g,' ')}`} /><span className="text-xs block">{photo.proof_type === 'seal' ? 'Seal codes' : photo.proof_type === 'pickup_departure' ? 'Goods collected' : photo.proof_type.replace(/_/g,' ')} · {new Date(photo.captured_at).toLocaleString()}</span></a>)}</div>
    {!photos.length && !error ? <p className="text-sm">No collection photographs recorded.</p> : null}
  </section>;
}
