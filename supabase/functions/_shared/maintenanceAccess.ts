export async function blockStaffWrite(request: Request, cors: Record<string, string>): Promise<Response | null> {
  const authorization = request.headers.get('Authorization');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!authorization || (serviceKey && authorization === `Bearer ${serviceKey}`)) return null;
  const headers = { ...cors, 'Content-Type': 'application/json' };
  try {
    const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/staff_writes_blocked`, {
      method: 'POST',
      headers: { apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '', Authorization: authorization, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (response.ok) {
      const blocked = await response.json();
      if (blocked === false) return null;
      if (blocked === true) {
        return new Response(JSON.stringify({ error: 'Staff read-only mode is active. Changes are paused.' }), { status: 403, headers });
      }
    }
    if (response.status === 401) {
      return new Response(JSON.stringify({ error: 'Sign in again to verify access.' }), { status: 401, headers });
    }
  } catch { /* Do not make a privileged change if staff access cannot be checked. */ }
  return new Response(JSON.stringify({ error: 'Could not verify staff write access. Try again shortly.' }), { status: 503, headers });
}

export async function blockDuringMaintenance(request: Request, cors: Record<string, string>): Promise<Response | null> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !key) return null;
  const authorization = request.headers.get('Authorization');
  try {
    const response = await fetch(`${url}/rest/v1/rpc/maintenance_status`, {
      method: 'POST', body: '{}',
      headers: { apikey: key, 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
    });
    if (response.status === 404) return null; // Staggered rollout before the migration.
    if (response.ok) {
      const status = await response.json();
      if (!status?.enabled || status.owner) return null;
    } else if (response.status === 401 && authorization) {
      return new Response(JSON.stringify({ error: 'Sign in again to verify access.' }), {
        status: 401, headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }
  } catch { /* Keep public operations closed when maintenance status cannot be checked. */ }
  return new Response(JSON.stringify({ error: 'Service temporarily unavailable. Please check again shortly.' }), {
    status: 503, headers: { ...cors, 'Content-Type': 'application/json', 'Retry-After': '60' },
  });
}
