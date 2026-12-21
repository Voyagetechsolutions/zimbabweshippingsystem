import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CreditCard, LockKeyhole, RefreshCw, ShieldCheck, Truck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import CompanyActivity from '@/components/admin/CompanyActivity';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/contexts/AuthContext';
import { useSuperAdmin } from '@/hooks/useSuperAdmin';
import { supabase } from '@/integrations/supabase/client';

const CollectionReconciliation = lazy(() => import('@/components/admin/CollectionReconciliation'));
const rpc = (name: string, args?: Record<string, boolean | number | string | null>) => supabase.rpc(name as never, args as never);
const formatDate = (date: string) => new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

type Attention = {
  readOnly: boolean;
  canManage: boolean;
  collectionCount: number;
  paymentCount: number;
  collections: { stop_id: string; tracking_number: string | null; reported_at: string }[];
  payments: {
    id: string;
    tracking_number: string | null;
    created_at: string;
    amount: number;
    currency: string;
    payment_method: string | null;
    transaction_id: string | null;
  }[];
};

const metrics = [
  ['Changes in 24 hours', 'changes24h'],
  ['People active in 24 hours', 'people24h'],
  ['Deletions in 7 days', 'deletions7d'],
  ['Access changes in 7 days', 'accessChanges7d'],
  ['Financial changes in 7 days', 'financialChanges7d'],
  ['Reported sync failures in 7 days', 'syncFailures7d'],
  ['Tables monitored', 'tablesMonitored'],
  ['Preserved change records', 'totalChanges'],
] as const;

function PaymentReview() {
  const [page, setPage] = useState({ offset: 0, revision: 0 });
  const [data, setData] = useState<Attention | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Attention['payments'][number] | null>(null);
  const [saving, setSaving] = useState(false);
  const amount = (payment: Attention['payments'][number]) =>
    `${payment.currency} ${Number(payment.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    void rpc('system_admin_attention', { p_payment_offset: page.offset }).then(({ data, error }) => {
      if (!active) return;
      if (error) setError(error.message);
      else {
        const result = data as Attention;
        if (page.offset > 0 && page.offset >= result.paymentCount) {
          setPage({ offset: Math.max(0, Math.floor((result.paymentCount - 1) / 5) * 5), revision: page.revision });
        } else setData(result);
      }
    }, () => { if (active) setError('Could not load the payments queue.'); });
    return () => { active = false; };
  }, [page]);

  async function reconcile(paymentId: string) {
    setSaving(true);
    setError('');
    try {
      const { error } = await rpc('set_payment_reconciled', { p_payment_id: paymentId, p_reconciled: true, p_notes: null });
      if (error) throw error;
      setPage((current) => ({ ...current, revision: current.revision + 1 }));
    } catch (error) {
      setError((error as { message?: string })?.message || 'Could not reconcile this payment.');
    } finally {
      setSaving(false);
    }
  }

  return <Card>
    <CardHeader>
      <CardTitle className="text-lg">Payments awaiting reconciliation</CardTitle>
      <CardDescription>Match each received payment against your finance records before marking it reconciled.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p role="status" className="text-sm text-muted-foreground">Loading payments…</p>}
      {data?.paymentCount === 0 && <p className="text-sm text-muted-foreground">No received payments awaiting reconciliation.</p>}
      {!!data?.payments.length && <>
        <ul className="divide-y border-y">
          {data.payments.map((payment) => <li key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-medium">{amount(payment)}</p>
              <p className="text-sm text-muted-foreground">
                {[payment.tracking_number, payment.payment_method, formatDate(payment.created_at)].filter(Boolean).join(' · ')}
              </p>
              <p className="break-all text-xs text-muted-foreground">
                {payment.transaction_id ? `Transaction ${payment.transaction_id}` : `Payment ID ${payment.id}`}
              </p>
            </div>
            <Button size="sm" variant="outline" disabled={saving || (data.readOnly && !data.canManage)} onClick={() => setSelected(payment)}>Mark reconciled</Button>
          </li>)}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{page.offset + 1}–{page.offset + data.payments.length} of {data.paymentCount}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={saving || page.offset === 0} onClick={() => setPage({ ...page, offset: page.offset - 5 })}>Previous</Button>
            <Button size="sm" variant="outline" disabled={saving || page.offset + 5 >= data.paymentCount} onClick={() => setPage({ ...page, offset: page.offset + 5 })}>Next</Button>
          </div>
        </div>
      </>}
      {!data && error && <Button variant="outline" onClick={() => setPage({ ...page, revision: page.revision + 1 })}>Try again</Button>}
      <AlertDialog open={!!selected} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark payment reconciled?</AlertDialogTitle>
            <AlertDialogDescription>{selected && `Confirm you have matched this ${amount(selected)} payment to your finance records.`}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (selected) void reconcile(selected.id); }}>Mark reconciled</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CardContent>
  </Card>;
}

function SystemAdmin() {
  const [params] = useSearchParams();
  const review = params.get('review');
  const [attention, setAttention] = useState<Attention | null>(null);
  const [overview, setOverview] = useState<Record<string, number> | null>(null);
  const [attentionError, setAttentionError] = useState('');
  const [overviewError, setOverviewError] = useState('');
  const [modeError, setModeError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (review === 'collections' || review === 'payments') return;
    let active = true;
    setLoading(true);
    setAttentionError('');
    setOverviewError('');
    void Promise.all([
      rpc('system_admin_attention').then(({ data, error }) => {
        if (!active) return;
        if (error) setAttentionError(error.message);
        else setAttention(data as Attention);
      }, () => { if (active) setAttentionError('Could not load Needs Attention.'); }),
      rpc('company_monitoring_overview').then(({ data, error }) => {
        if (!active) return;
        if (error) setOverviewError(error.message);
        else setOverview(data as Record<string, number>);
      }, () => { if (active) setOverviewError('Could not load company monitoring.'); }),
    ]).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh, review]);

  async function saveMode() {
    if (!attention || saving) return;
    setSaving(true);
    setModeError('');
    try {
      const { data, error } = await rpc('set_staff_read_only', { p_enabled: !attention.readOnly });
      if (error) throw error;
      setAttention((current) => current ? { ...current, readOnly: data === true } : current);
    } catch (error) {
      const message = (error as { message?: string })?.message;
      setModeError(message || 'Could not update staff access. Refresh and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-muted/40 px-4 py-6 sm:px-6 lg:py-10">
      <div className="mx-auto max-w-6xl space-y-7">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-6">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-zim-green/10 p-3 text-zim-green dark:text-green-400"><ShieldCheck aria-hidden="true" className="h-6 w-6" /></div>
            <div>
              <p className="text-sm text-muted-foreground">Zimbabwe Shipping</p>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">System Admin</h1>
            </div>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard"><ArrowLeft className="mr-2 h-4 w-4" />Operations dashboard</Link>
          </Button>
        </header>

        {review === 'collections' || review === 'payments' ? (
          <section className="space-y-4">
            <Button asChild variant="outline" size="sm"><Link to="/super-admin"><ArrowLeft className="mr-2 h-4 w-4" />Back to Needs Attention</Link></Button>
            <Suspense fallback={<p role="status">Loading review…</p>}>
              {review === 'collections' ? <CollectionReconciliation /> : <PaymentReview />}
            </Suspense>
          </section>
        ) : (
          <>
            <section aria-labelledby="needs-attention" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="needs-attention" className="text-xl font-semibold tracking-tight">Needs Attention</h2>
                <Button size="sm" variant="outline" disabled={loading || saving} onClick={() => setRefresh((value) => value + 1)}>
                  <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh
                </Button>
              </div>
              {attentionError && <p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm">Could not refresh alerts. {attentionError}</p>}
              {loading && !attention && <p role="status" className="text-sm text-muted-foreground">Loading alerts…</p>}
              {attention && <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex gap-2 text-base"><Truck className="h-5 w-5 text-muted-foreground" />Collection sync failures</CardTitle>
                    <CardDescription>Reported failures still awaiting a successful sync or office review.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-3xl font-semibold tabular-nums">{attention.collectionCount.toLocaleString()}</p>
                    {attention.collections.length ? <ul className="divide-y border-y text-sm">
                      {attention.collections.map((item) => (
                        <li key={item.stop_id} className="flex flex-wrap justify-between gap-2 py-2">
                          <span>{item.tracking_number || `Stop ${item.stop_id.slice(0, 8)}`}</span>
                          <time dateTime={item.reported_at} className="text-muted-foreground">{formatDate(item.reported_at)}</time>
                        </li>
                      ))}
                    </ul> : <p className="text-sm text-muted-foreground">No unresolved failures reported.</p>}
                    <Button asChild variant="outline" size="sm"><Link to="?review=collections">Review collections<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex gap-2 text-base"><CreditCard className="h-5 w-5 text-muted-foreground" />Payments awaiting reconciliation</CardTitle>
                    <CardDescription>Received payments still to be matched to finance records.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-3xl font-semibold tabular-nums">{attention.paymentCount.toLocaleString()}</p>
                    {attention.payments.length ? <ul className="divide-y border-y text-sm">
                      {attention.payments.map((item) => (
                        <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2">
                          <span>{item.tracking_number || `Payment ${item.id.slice(0, 8)}`}</span>
                          <span className="text-muted-foreground">{item.currency} {Number(item.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · <time dateTime={item.created_at}>{formatDate(item.created_at)}</time></span>
                        </li>
                      ))}
                    </ul> : <p className="text-sm text-muted-foreground">No received payments awaiting reconciliation.</p>}
                    <Button asChild variant="outline" size="sm"><Link to="?review=payments">Review payments<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                  </CardContent>
                </Card>
              </div>}
            </section>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg"><LockKeyhole className="h-5 w-5 text-muted-foreground" />Staff access</CardTitle>
                <CardDescription>Pause changes for admins, regional admins, finance, drivers and other staff. Customers can continue using the service.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {attention ? (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4">
                    <div>
                      <label htmlFor="staff-read-only" className="font-medium">Staff read-only mode</label>
                      <p id="staff-read-only-description" className="mt-1 text-sm text-muted-foreground">Staff can still view records. The verified owner retains edit access.</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant={attention.readOnly ? 'default' : 'secondary'}>{attention.readOnly ? 'Read-only' : 'Edits allowed'}</Badge>
                      {attention.canManage && <Switch id="staff-read-only" aria-describedby="staff-read-only-description" checked={attention.readOnly} disabled={loading || saving || !!attentionError} onCheckedChange={() => setConfirm(true)} />}
                    </div>
                  </div>
                ) : <p className="text-sm text-muted-foreground">{loading ? 'Checking staff access…' : 'Staff access status is unavailable.'}</p>}
                {modeError && <p role="alert" className="text-sm text-destructive">{modeError}</p>}
                {saving && <p role="status" className="text-sm text-muted-foreground">Saving staff access…</p>}
              </CardContent>
            </Card>
            <AlertDialog open={confirm} onOpenChange={setConfirm}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{attention?.readOnly ? 'Restore staff edit access?' : 'Turn on staff read-only mode?'}</AlertDialogTitle>
                  <AlertDialogDescription>{attention?.readOnly ? 'Staff can make changes again using their existing permissions.' : 'Staff can still view records, but they cannot save changes such as collections, payment reconciliation or staff updates. Customer access continues.'}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void saveMode()}>{attention?.readOnly ? 'Restore edit access' : 'Turn on read-only mode'}</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <section aria-labelledby="monitoring" className="space-y-4">
              <h2 id="monitoring" className="text-xl font-semibold tracking-tight">Company monitoring</h2>
              {overviewError && <p role="alert" className="text-sm text-destructive">{overviewError}</p>}
              {overview && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {metrics.map(([label, key]) => <Card key={key}><CardContent className="p-4">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">{overview[key]?.toLocaleString() ?? '—'}</p>
                </CardContent></Card>)}
              </div>}
            </section>
            <CompanyActivity />
          </>
        )}
      </div>
    </main>
  );
}

export default function SuperAdminDashboard() {
  const { user } = useAuth();
  const { allowed, loading } = useSuperAdmin();
  if (loading) return <main className="p-8" role="status">Checking super admin access…</main>;
  if (!allowed || !user) return <main className="space-y-4 p-8">
    <h1 className="text-2xl font-semibold">Super admin access required</h1>
    <Button asChild variant="outline"><Link to="/dashboard">Return to dashboard</Link></Button>
  </main>;
  return <SystemAdmin key={user.id} />;
}
