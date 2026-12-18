import { Helmet } from 'react-helmet';
import { canonicalHost, shippingLandingPages } from '@/utils/shippingLandingPages';
import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useMaintenance, type MaintenanceStatus } from '@/utils/serviceAccess';

const readMaintenance = () => (supabase.rpc as any)('maintenance_status');
const indexable = new Set(['/', '/pricing', '/services', '/contact', '/about', '/faq', '/gallery', '/book', '/collection-schedule', '/shipping-guidelines', '/terms-and-conditions', '/privacy-policy', ...Object.keys(shippingLandingPages)]);
const recovery = new Set(['/auth', '/auth/callback', '/reset-password']);

function MaintenanceControls({ status, token, onChange }: { status: MaintenanceStatus; token?: string; onChange: () => void }) {
  const [message, setMessage] = useState(status.message);
  const [resume, setResume] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function toggle() {
    const enabling = !status.enabled;
    if (enabling && !window.confirm('Enable maintenance for the website and both apps? Only your owner account will retain access.')) return;
    setBusy(true);
    setError('');
    try {
      const { error } = await (supabase.rpc as any)('set_maintenance', {
        p_enabled: enabling, p_message: message,
        p_resume_at: enabling && resume ? new Date(resume).toISOString() : null,
      });
      if (error) throw error;
      onChange();
    } catch (error: any) { setError(error.message); }
    finally { setBusy(false); }
  }
  async function continueToSite() {
    if (!token) return;
    try {
      const response = await fetch('/maintenance-session', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok && !import.meta.env.DEV) throw new Error('Owner access could not be verified. Sign in again and retry.');
      window.location.assign('/dashboard');
    } catch (error: any) { setError(error.message); }
  }
  return <main className="mx-auto max-w-xl space-y-5 p-8">
    <h1 className="text-3xl font-bold">Maintenance mode</h1>
    <p>Website and apps are {status.enabled ? 'in maintenance' : 'open'}.</p>
    {!status.enabled && <>
      <label className="block">Message<textarea className="mt-1 w-full rounded border bg-background p-3" value={message} onChange={event => setMessage(event.target.value)} maxLength={300} /></label>
      <label className="block">Expected return time <span className="text-sm">(optional)</span><input className="ml-2 rounded border bg-background p-2" value={resume} onChange={event => setResume(event.target.value)} type="datetime-local" /></label>
    </>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-4">
      <button type="button" className="rounded bg-primary px-4 py-2 text-primary-foreground" disabled={busy} onClick={() => void toggle()}>{status.enabled ? 'Reopen service' : 'Enable maintenance'}</button>
      {status.enabled ? <button type="button" className="underline" onClick={() => void continueToSite()}>Open owner dashboard</button> : <Link to="/dashboard" className="underline">Back to dashboard</Link>}
    </div>
  </main>;
}

export default function WebsiteAccess({ children }: { children: ReactNode }) {
  const { user, session, signOut, loading } = useAuth();
  const { pathname } = useLocation();
  const status = useMaintenance(readMaintenance, user?.id ?? null);
  if (pathname === '/maintenance-owner' && status.owner && status.state) {
    return <MaintenanceControls status={status.state} token={session?.access_token} onChange={status.refresh} />;
  }
  if (pathname === '/maintenance-owner' && (loading || !status.state)) return <p className="p-8" role="status">Checking owner access…</p>;
  if ((status.blocked || pathname === '/maintenance-owner') && !recovery.has(pathname)) {
    return <main className="grid min-h-screen place-items-center bg-[#102b25] px-6 text-center text-white"><div className="max-w-lg space-y-5">
      <div aria-hidden="true" className="flex justify-center gap-3 text-5xl"><span>👷</span><span className="motion-safe:animate-bounce">🛠️</span><span>👷</span></div>
      <h1 className="text-4xl font-bold">{status.blocked ? 'Maintenance in progress' : 'Maintenance controls'}</h1>
      <p>{status.blocked ? status.state?.message || 'Our crew is working on the service. Please check back shortly.' : 'Sign in with the owner account to manage maintenance.'}</p>
      {status.state?.resumeAt && status.blocked && <p>Expected back {new Date(status.state.resumeAt).toLocaleString()}</p>}
      {user ? <button type="button" className="underline" onClick={() => void signOut()}>Sign out</button> : <Link className="underline" to="/auth?next=%2Fmaintenance-owner">Owner sign-in</Link>}
      {status.blocked && <button type="button" className="block mx-auto underline" onClick={() => void status.refresh()}>Check again</button>}
    </div></main>;
  }
  return <>
    <Helmet>{indexable.has(pathname) ? <link rel="canonical" href={`${canonicalHost}${pathname}`} /> : <meta name="robots" content="noindex,follow" />}</Helmet>
    {children}
    {status.owner && <Link to="/maintenance-owner" className="fixed bottom-4 left-4 z-40 rounded-md border bg-background px-3 py-2 text-sm shadow">Maintenance mode</Link>}
  </>;
}
