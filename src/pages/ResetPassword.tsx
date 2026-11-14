import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BookingNotice } from '@/components/booking/BookingFeedback';
import { PASSWORD_HELP, validNewPassword } from '@/utils/authNavigation';

export default function ResetPassword() {
  const [ready, setReady] = useState(false);
  const [valid, setValid] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState(false);
  useEffect(() => {
    let active = true;
    (async () => {
      const query = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.slice(1));
      if (query.has('error') || hash.has('error') || query.has('error_description') || hash.has('error_description')) throw new Error('Expired link');
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session) throw new Error('No recovery session');
      if (active) setValid(true);
    })().catch(() => { if (active) setMessage('Password-reset link: this link is missing, expired or already used. Return to sign in, enter your email, and select Forgot Password to request a fresh link. Open it in this browser.'); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !valid) return;
    if (!validNewPassword(password)) { setMessage(`New password: ${PASSWORD_HELP}`); document.getElementById('new-password')?.focus(); return; }
    if (password !== confirmation) { setMessage('Confirm password: both passwords must match.'); document.getElementById('confirm-password')?.focus(); return; }
    setSaving(true); setMessage('');
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) { setMessage(/same_password|same password|different/i.test(error.code || error.message) ? 'New password: choose a password different from your current one.' : 'Password could not be saved. Try again, or request a fresh reset link if this one has expired.'); return; }
      setPassword(''); setConfirmation(''); setComplete(true);
      // Do not leave the recovery session logged in after changing the password.
      await supabase.auth.signOut({ scope: 'local' });
    } catch { setMessage('Password could not be saved. Check your connection and try again.'); }
    finally { setSaving(false); }
  };
  return <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4 dark:bg-gray-900">
    <section className="w-full max-w-md space-y-5 rounded-xl border bg-white p-6 shadow-sm dark:bg-gray-800">
      <h1 className="text-2xl font-bold">{complete ? 'Password updated' : 'Reset your password'}</h1>
      {!ready ? <p>Checking your reset link...</p> : complete ? <><p>Your password has been changed. Sign in using your new password.</p><Link to="/auth" className="text-zim-green underline">Sign in</Link></> : <>
        <BookingNotice message={message} />
        {valid && <form onSubmit={save} className="space-y-4">
          <div><Label htmlFor="new-password">New password</Label><Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={e => { setPassword(e.target.value); setMessage(''); }} disabled={saving} required /><p className="mt-1 text-sm text-gray-500">{PASSWORD_HELP}</p></div>
          <div><Label htmlFor="confirm-password">Confirm password</Label><Input id="confirm-password" type="password" autoComplete="new-password" value={confirmation} onChange={e => { setConfirmation(e.target.value); setMessage(''); }} disabled={saving} required /></div>
          <Button type="submit" disabled={saving} className="w-full bg-zim-green">{saving ? 'Saving...' : 'Save new password'}</Button>
        </form>}
        <Link to="/auth" className="block text-sm text-zim-green underline">Return to sign in</Link>
      </>}
    </section>
  </main>;
}
