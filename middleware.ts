const endpoint = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const apiKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const ownerCookie = '__Host-zs-maintenance-owner';
const recovery = new Set(['/auth', '/auth/callback', '/reset-password', '/maintenance-owner']);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, part => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[part] || part));

async function status(token?: string) {
  if (!endpoint || !apiKey) return null;
  try {
    const response = await fetch(`${endpoint}/rest/v1/rpc/maintenance_status`, {
      method: 'POST', headers: { apikey: apiKey, ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
      body: '{}', cache: 'no-store', signal: AbortSignal.timeout(2500),
    });
    return response.ok ? await response.json() as { enabled: boolean; owner: boolean; message: string; resumeAt: string | null } : null;
  } catch { return null; }
}

export default async function middleware(request: Request) {
  const { pathname, origin } = new URL(request.url);
  if (pathname === '/maintenance-session') {
    if (request.headers.get('Origin') !== origin) return new Response(null, { status: 403 });
    if (request.method === 'DELETE') return new Response(null, { status: 204, headers: {
      'Cache-Control': 'no-store', 'Set-Cookie': `${ownerCookie}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
    } });
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    const token = request.headers.get('Authorization')?.match(/^Bearer ([\w.-]+)$/)?.[1];
    if (!token || !(await status(token))?.owner) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: {
      'Cache-Control': 'no-store', 'Set-Cookie': `${ownerCookie}=${token}; Path=/; Max-Age=1800; HttpOnly; Secure; SameSite=Strict`,
    } });
  }
  if (recovery.has(pathname) || pathname === '/robots.txt' || pathname === '/sitemap.xml'
    || pathname.startsWith('/assets/') || pathname.startsWith('/.well-known/')
    || /\.(?:css|js|mjs|png|jpe?g|avif|webp|svg|ico|woff2?)$/i.test(pathname)) return;
  const state = await status();
  if (!state?.enabled) return;
  const token = request.headers.get('cookie')?.split(';').map(item => item.trim()).find(item => item.startsWith(`${ownerCookie}=`))?.slice(ownerCookie.length + 1);
  if (token && (await status(token))?.owner) return;
  const message = escapeHtml(state.message || 'Our crew is working on the service. Please check back shortly.');
  const expected = state.resumeAt && Date.parse(state.resumeAt) > Date.now() ? new Date(state.resumeAt) : null;
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maintenance | Zimbabwe Shipping</title><style>body{background:#102b25;color:white;text-align:center;font:18px system-ui;min-height:92vh;display:grid;place-items:center}main{max-width:36rem;padding:1rem}.crew{font-size:3rem;animation:work 1.2s alternate infinite}a{color:#d7e982}@keyframes work{to{transform:translateY(-.5rem)}}@media(prefers-reduced-motion:reduce){.crew{animation:none}}</style><main><div aria-hidden="true" style="font-size:3rem">👷 <span class="crew" style="display:inline-block">🛠️</span> 👷</div><h1>Maintenance in progress</h1><p>${message}</p>${expected ? `<p>Expected back <time datetime="${expected.toISOString()}">${expected.toUTCString()}</time></p>` : ''}<p><a href="/auth?next=%2Fmaintenance-owner">Owner sign-in</a></p></main></html>`, {
    status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': expected?.toUTCString() ?? '900' },
  });
}
