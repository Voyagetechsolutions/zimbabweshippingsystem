import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { authNext } from '@/utils/authNavigation';
import { BookingNotice } from '@/components/booking/BookingFeedback';

export default function AuthCallback() {
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(location.search);
    const hash = new URLSearchParams(location.hash.slice(1));
    (async () => {
      if (params.has('error') || hash.has('error') || params.has('error_description') || hash.has('error_description')) throw new Error('Invalid link');
      // The shared PKCE client detects the URL and exchanges its code during
      // initialization. getSession waits for that; exchanging it twice fails.
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session) throw new Error('No verified session');
      if (active) navigate(params.get('type') === 'recovery' || hash.get('type') === 'recovery' ? '/reset-password' : authNext(location.search), { replace: true });
    })().catch(() => {
      if (active) setError('This confirmation link has expired or could not be verified. Open the latest email link in the browser where you signed up, or sign in if your email is already confirmed.');
    });
    return () => { active = false; };
  }, [location.search, location.hash, navigate]);
  return <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
    <h1 className="text-2xl font-bold">{error ? 'Check your confirmation link' : 'Confirming your account'}</h1>
    {error ? <><BookingNotice message={error} /><Link className="text-zim-green underline" to={`/auth?${new URLSearchParams({ next: authNext(location.search) })}`}>Return to sign in</Link></> : <p>Please wait while we finish signing you in.</p>}
  </main>;
}
