/** Restrict post-auth navigation to this website and avoid authentication loops. */
export function safeAuthNext(value: string | null | undefined): string {
  if (!value?.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f]/.test(value)) return '/dashboard';
  try {
    const url = new URL(value, 'https://shipping.invalid');
    if (url.origin !== 'https://shipping.invalid' || /^\/(auth|reset-password)(\/|$)/i.test(decodeURIComponent(url.pathname))) return '/dashboard';
    return url.pathname + url.search + url.hash;
  } catch { return '/dashboard'; }
}

export function authNext(search: string) {
  return safeAuthNext(new URLSearchParams(search).get('next'));
}

export function authTab(search: string): 'login' | 'register' {
  const params = new URLSearchParams(search);
  return params.get('signup') === 'true' || ['signup', 'register'].includes(params.get('mode') || '') ? 'register' : 'login';
}

export const PASSWORD_HELP = 'Use at least 8 characters with uppercase, lowercase, a number and a symbol.';
export const validNewPassword = (value: string) => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(value);
