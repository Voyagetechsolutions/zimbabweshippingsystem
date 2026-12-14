export type WorkspaceRole = 'UK' | 'Ireland' | 'Company';
export type WorkKind = 'booking' | 'quote' | 'enquiry' | 'support';
export type WorkspaceView = 'overview' | WorkKind | 'unassigned' | 'waiting' | 'schedule' | 'runs' | 'groups' | 'missed' | 'accounts';

export const workspaceTitle = (role: WorkspaceRole) => `${role} Admin`;
export const viewLabels: Record<WorkspaceView, string> = {
  overview: 'Overview', booking: 'Bookings', quote: 'Quotes', enquiry: 'Enquiries',
  support: 'Support', waiting: 'Awaiting response', unassigned: 'Needs assignment', schedule: 'Schedule', runs: 'Runs', groups: 'Collection groups', missed: 'Missed collections', accounts: 'Regional access',
};
export const workspaceViews = (role: WorkspaceRole): WorkspaceView[] => [
  'overview','waiting','booking','quote','enquiry','support','schedule','runs','groups','missed',
  ...(role === 'Company' ? ['unassigned','accounts'] as const : []),
];

export type WorkspaceRecord = {
  id: string; kind: WorkKind; label: string; status: string; region: string | null;
  body: string | null; contact?: string; created_at: string; responded_at: string | null; responded_by: string | null;
  booking?: { invoice_number: string | null; total: number | null; paid: number | null; currency: string; pickup?: string; phone?: string; route?: string };
};
export type WorkspaceAccount = { id: string; email: string; label: string; region: string };
export type WorkspaceRun = {
  id: string; route_name: string; run_date: string; run_type: string; status: string;
  driver: string | null; stops: number; completed: number; missed: number;
};
export type WorkspaceSchedule = {
  routes: { id: string; route: string; region: string }[];
  drivers: { id: string; label: string }[];
  dates: { id: string; route: string; pickup_on: string }[];
};
export type WorkspaceOverview = {
  finance: { currency: string; invoices: number; invoiced: number; received: number; outstanding: number; overdue: number }[];
  periods: { period: string; currency: string; invoiced: number; received: number; outstanding: number }[];
  response: { kind: WorkKind; received: number; waiting: number; oldest: string | null; median_hours: number | null; median_quote_hours: number | null }[];
  performance: { driver: string; route_name: string | null; region: string; planned: number; completed: number; missed: number; rescheduled: number }[];
  unassigned: number | null;
};

export function workspaceMoney(value: number | null, currency: string) {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: /^[A-Z]{3}$/.test(currency) ? currency : 'GBP' }).format(value ?? 0);
}
export const workspaceTimestamp = (value: string) => new Date(value).toLocaleString('en-GB', { dateStyle:'medium',timeStyle:'short' });
export const workspaceDate = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString('en-GB');

export function overviewSections(data: WorkspaceOverview) {
  return [
    { title: 'Finance by currency', rows: data.finance.map(row => ({
      title: `${row.currency} · ${row.invoices} invoices`,
      body: `Invoiced ${workspaceMoney(row.invoiced,row.currency)} · Received ${workspaceMoney(row.received,row.currency)} · Outstanding ${workspaceMoney(row.outstanding,row.currency)} · Overdue ${workspaceMoney(row.overdue,row.currency)}`,
    })) },
    { title: 'Staff response times', rows: data.response.map(row => ({
      title: `${viewLabels[row.kind]} · ${row.waiting} awaiting a recorded response`,
      body: `${row.median_hours === null ? 'No measured responses' : `Median first response ${row.median_hours} hours`}${row.kind === 'quote' && row.median_quote_hours != null ? ` · Median time to issue quote ${row.median_quote_hours} hours` : ''}${row.oldest ? ` · Oldest ${workspaceDate(row.oldest)}` : ''}`,
    })) },
    { title: 'Collections and driver performance · last 30 days', rows: data.performance.map(row => ({
      title: `${row.driver} · ${row.route_name || 'No route'} · ${row.region || 'Unassigned'}`,
      body: `${row.planned} stops · ${row.completed} collected (${row.planned ? Math.round(100 * row.completed / row.planned) : 0}%) · ${row.missed} missed · ${row.rescheduled} rescheduled`,
    })) },
    { title: 'Finance by collection period', rows: data.periods.map(row => ({
      title: `${row.period} · ${row.currency}`,
      body: `Invoiced ${workspaceMoney(row.invoiced,row.currency)} · Received ${workspaceMoney(row.received,row.currency)} · Outstanding ${workspaceMoney(row.outstanding,row.currency)}`,
    })) },
  ];
}

export type WorkspaceGroup = { id: string; route: string; collection_date: string; status: string; shipments: number };
export type WorkspaceMissed = { id: string; reference: string; route_name: string; run_date: string; failure_reason: string | null };
export const groupStatuses = ['At Warehouse', 'In Transit', 'Arrived in Zimbabwe'];
export type GroupPreview = { ids: string[]; eligible: number; skipped: number };
