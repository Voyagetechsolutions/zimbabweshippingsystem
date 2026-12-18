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
