import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';

type Row = { id: string; full_name: string; email: string; joined_at: string | null; stamps: number; rewards: number;
  pending_refunds: { shipmentId: string; reference: string; currency: string; amount: number }[] };

export default function LoyaltyAdmin() {
  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    void (supabase.rpc as any)('loyalty_admin', { p_search: query, p_offset: page*50 }).then(({ data, error }: any) => {
      if (!active) return;
      setRows(data ?? []);
      setError(error?.message || '');
      setBusy(false);
    });
    return () => { active = false; };
  }, [page, query, revision]);
  const recordRefund = async (shipmentId: string) => {
    const reference = window.prompt('After sending the refund, enter the payment provider refund reference.');
    if (!reference?.trim()) return;
    setBusy(true);
    const { error } = await (supabase.rpc as any)('loyalty_record_refund', { p_shipment_id: shipmentId, p_reference: reference.trim() });
    setError(error?.message || '');
    if (!error) setRevision(value => value + 1);
    setBusy(false);
  };
  return <main className="mx-auto max-w-5xl space-y-5 p-6">
    <Link className="underline" to="/dashboard">Back to dashboard</Link>
    <h1 className="text-3xl font-bold">Loyalty Program</h1>
    <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); setPage(0); setQuery(search.trim()); setRevision(value => value + 1); }}>
      <input aria-label="Search by customer name or email" placeholder="Customer name or email" className="rounded border bg-background p-2" value={search} onChange={event => setSearch(event.target.value)} />
      <button className="rounded border px-4" disabled={busy} type="submit">Search</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Loading customers…</p>}
    {!busy && !error && !rows.length && <p>No customers found.</p>}
    {!!rows.length && <div className="overflow-x-auto"><table className="w-full text-left">
      <thead><tr><th>Customer</th><th>Membership</th><th>Rewards redeemed</th><th>Refunds</th></tr></thead>
      <tbody>{rows.map(row => <tr className="border-t" key={row.id}>
        <td className="py-3 pr-5"><p className="font-medium">{row.full_name || row.email}</p>{row.full_name && <p className="text-sm text-muted-foreground">{row.email}</p>}</td>
        <td className="pr-5">{!row.joined_at ? 'Not enrolled' : row.stamps === 5 ? '20% reward ready' : `${row.stamps} of 5 stamps`}</td>
        <td>{row.rewards}</td><td>{row.pending_refunds.map(refund => <div key={refund.shipmentId} className="py-2">
          {refund.reference} · {refund.currency} {Number(refund.amount).toFixed(2)} <button type="button" disabled={busy} className="underline" onClick={() => void recordRefund(refund.shipmentId)}>Record refund</button>
        </div>)}</td>
      </tr>)}</tbody>
    </table></div>}
    <div className="flex gap-4">
      <button type="button" className="underline disabled:opacity-40" disabled={busy || page === 0} onClick={() => setPage(value => value - 1)}>Previous</button>
      <span>Page {page + 1}</span>
      <button type="button" className="underline disabled:opacity-40" disabled={busy || rows.length < 50} onClick={() => setPage(value => value + 1)}>Next</button>
    </div>
  </main>;
}
