export interface CompanyActivity {
 id: string; occurred_at: string; actor_id: string | null; actor_name: string | null;
 actor_role: string | null; actor_kind: string; action: string; entity_type: string;
 entity_id: string | null; changed_fields: string[]; before_data: unknown; after_data: unknown;
 source: 'database' | 'legacy' | 'authentication'; transaction_id: string | null;
}
export interface AuditAccount {id: string; name: string; email: string; role: string; active: boolean; super_admin: boolean}
export interface ActivityReport {rows: CompanyActivity[]; total: number; capture_started_at: string | null; tables: string[]}
export const auditSourceLabel = (source: CompanyActivity['source']) => source === 'database' ? 'Server change' : source === 'legacy' ? 'Earlier activity record' : 'Sign-in service';
export function activityFilters(from: string, to: string, actor: string, entity: string, action: string, source: string, search: string, offset = 0) {
 // Local date inputs deliberately include the full final day (exclusive next midnight).
 let end: string | null = null;
 if (to) { const d = new Date(`${to}T00:00:00`); d.setDate(d.getDate() + 1); end = d.toISOString(); }
 return {p_from: from ? new Date(`${from}T00:00:00`).toISOString() : null, p_to: end,
 p_actor: actor || null, p_entity: entity || null, p_action: action || null, p_source: source || null,
 p_search: search.trim() || null, p_limit: 50, p_offset: offset};
}
export function auditCsv(rows: CompanyActivity[]) {
 // Neutralize spreadsheet formulas as well as RFC4180 quoting.
 const cell = (v: unknown) => '"' + String(v ?? '').replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""') + '"';
 return [['Event ID','Transaction ID','Time','Actor','Actor ID','Role','Action','Entity','Record ID','Source','Changed fields','Before','After'],
 ...rows.map(r=>[r.id,r.transaction_id,r.occurred_at,r.actor_name||r.actor_kind,r.actor_id,r.actor_role,r.action,r.entity_type,r.entity_id,r.source,r.changed_fields.join(', '),JSON.stringify(r.before_data),JSON.stringify(r.after_data)])]
 .map(row=>row.map(cell).join(',')).join('\r\n');
}
