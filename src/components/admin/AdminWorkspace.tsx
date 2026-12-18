import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminWorkspace, type WorkspaceRpc } from '@/utils/useAdminWorkspace';
import { groupStatuses, type GroupPreview, type WorkspaceGroup, type WorkspaceMissed, overviewSections, viewLabels, workspaceDate, workspaceTimestamp, workspaceMoney, workspaceTitle, workspaceViews, type WorkspaceAccount, type WorkspaceRecord, type WorkspaceRole, type WorkspaceRun, type WorkspaceSchedule } from '@/utils/adminWorkspace';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';

const rpc: WorkspaceRpc = (name, args) => supabase.rpc(name as never, args as never);
const field = 'rounded-md border bg-background p-2 text-sm';
const choice = (value: string, text = value) => <option key={value} value={value}>{text}</option>;

export default function AdminWorkspace({ role, openCompanyTools }: { role: WorkspaceRole; openCompanyTools?: () => void }) {
  const { signOut } = useAuth();
  const w = useAdminWorkspace(role, rpc);
  const [group, setGroup] = useState<{ id: string; status: string; preview: GroupPreview } | null>(null);
  const [groupStatus, setGroupStatus] = useState(groupStatuses[0]);
  const [missedId, setMissedId] = useState('');
  const [operationError, setOperationError] = useState('');
  const [record, setRecord] = useState<WorkspaceRecord | null>(null);
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const paymentId = useRef('');
  const [method, setMethod] = useState('Bank Transfer');
  const [assignment, setAssignment] = useState('UK');
  const [email, setEmail] = useState('');
  const [route, setRoute] = useState('');
  const [driver, setDriver] = useState('');
  const [date, setDate] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [bookingRoute, setBookingRoute] = useState('');
  const [drivers, setDrivers] = useState<WorkspaceSchedule['drivers']>([]);
  const [routes, setRoutes] = useState<WorkspaceSchedule['routes']>([]);
  const finish = async (name: string, args: Record<string, unknown>) => {
    if (await w.execute(name, args)) { setRecord(null); setNote(''); setAmount(''); }
  };
  const action = (name: string, id: string | null, data: Record<string, unknown>) =>
    finish('regional_workspace_action', { p_action: name, p_id: id, p_data: data });
  const records = Array.isArray(w.data) ? w.data as WorkspaceRecord[] : [];
  const change = (id: typeof w.view) => { setRecord(null);setGroup(null);setMissedId('');setOperationError(''); w.changeView(id); };
  const selected = (r: WorkspaceRecord) => { setRecord(r);paymentId.current='';setAssignment(r.region || 'UK'); setNote(''); setAmount(''); };
  const loadRunChoices = async () => {
    const { data } = await rpc('staff_regional_workspace', { p_view: 'schedule', p_region: w.region });
    setDrivers(data?.drivers || []); setRoutes(data?.routes || []);
  };
  const currency = record?.region === 'Ireland' ? 'EUR' : 'GBP';
  const validAmount = Number.isFinite(Number(amount)) && Number(amount) > 0;

  return <main className="min-h-screen bg-muted/40 px-4 py-6 md:px-10">
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{workspaceTitle(role)}</h1>
        <div className="flex flex-wrap gap-2">
          {openCompanyTools && <Button variant="outline" onClick={openCompanyTools}>Company operations</Button>}
          <Button variant="outline" asChild><Link to="/admin/loyalty">Loyalty Program</Link></Button>
          <Button variant="outline" onClick={w.refresh}>Refresh</Button>
          <Button variant="outline" onClick={() => void signOut()}>Sign out</Button>
        </div>
      </header>
      {role === 'Company' && <label className="flex items-center gap-3 text-sm">View region
        <select className={field} value={w.region || ''} onChange={e => { setRecord(null);setGroup(null);setMissedId('');setOperationError('');setRoute(''); setPicked([]); setRoutes([]); w.changeRegion(e.target.value || null); }}>
          {choice('', 'Company overview')}{choice('UK')}{choice('Ireland')}
        </select>
      </label>}
      <nav aria-label="Workspace sections" className="flex flex-wrap gap-2">{workspaceViews(role).map(id =>
        <Button key={id} aria-pressed={w.view === id} variant={w.view === id ? 'default' : 'outline'} onClick={() => change(id)}>{viewLabels[id]}</Button>
      )}</nav>
      {operationError && <p role="alert" className="rounded-md border p-3 text-sm">{operationError}</p>}
      {w.error && <p role="alert" className="rounded-md border p-3 text-sm">{w.error}</p>}
      {!w.data && !w.error && <p role="status">Loading {viewLabels[w.view].toLowerCase()}…</p>}

      {w.view === 'overview' && w.data && <div className="grid gap-4 lg:grid-cols-2">
        {overviewSections(w.data).map(section => <Card key={section.title}><CardContent className="space-y-3 p-5">
          <h2 className="font-semibold">{section.title}</h2>
          {section.rows.length ? section.rows.map((row, i) => <div key={i} className="border-t pt-3">
            <h3 className="text-sm font-semibold">{row.title}</h3><p className="text-sm text-muted-foreground">{row.body}</p>
          </div>) : <p className="text-sm text-muted-foreground">No records in this view.</p>}
        </CardContent></Card>)}
      </div>}

      {w.view === 'accounts' && w.data && <Card><CardContent className="space-y-3 p-5">
        <h2 className="font-semibold">Regional access</h2>
        <p className="text-sm text-muted-foreground">Assign a verified, dedicated sign-in account to a region.</p>
        <label className="block text-sm">Account email<Input type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="flex gap-3 text-sm">Region<select className={field} value={assignment} onChange={e => setAssignment(e.target.value)}>{choice('UK')}{choice('Ireland')}</select></label>
        <Button disabled={w.busy || !email.trim()} onClick={() => void action('assign_account', null, { email, region: assignment })}>Assign access</Button>
        {(w.data as WorkspaceAccount[]).map(a => <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
          <span>{a.email} · {a.region}</span>
          <Button variant="outline" disabled={w.busy} onClick={() => void action('remove_account', null, { email: a.email })}>Remove access</Button>
        </div>)}
      </CardContent></Card>}

      {w.view === 'schedule' && w.data && <Card><CardContent className="space-y-3 p-5">
        <h2 className="font-semibold">Published collection dates</h2>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Collection route" className={field} value={route} onChange={e => setRoute(e.target.value)}>{choice('', 'Choose route')}{(w.data as WorkspaceSchedule).routes.map(r => choice(r.id,r.route))}</select>
          <Input aria-label="Collection date" className="w-auto" type="date" value={date} onChange={e => setDate(e.target.value)} />
          <Button disabled={w.busy || !route || !date} onClick={() => void finish('admin_add_collection_date', { p_schedule_id: route, p_date: date })}>Publish date</Button>
        </div>
        {(w.data as WorkspaceSchedule).dates.map(d => <p key={d.id} className="border-t pt-2 text-sm">{workspaceDate(d.pickup_on)} · {d.route}</p>)}
      </CardContent></Card>}

      {w.view === 'runs' && w.data && <Card><CardContent className="space-y-3 p-5">
        <h2 className="font-semibold">Runs</h2>
        {(w.data as WorkspaceRun[]).map(r => <div key={r.id} className="border-t pt-2 text-sm">
          <h3 className="font-medium">{r.route_name} · {workspaceDate(r.run_date)} · {r.run_type === 'delivery' ? 'Delivery' : 'Collection'}</h3>
          <p className="text-muted-foreground">{r.driver || 'Unassigned'} · {r.status} · {r.completed}/{r.stops} completed · {r.missed} missed</p>
        </div>)}
      </CardContent></Card>}

      {w.view === 'groups' && w.data && <Card><CardContent className="space-y-3 p-5">
        <label className="flex gap-2 text-sm">Group status
          <select className={field} value={groupStatus} onChange={event => {setGroupStatus(event.target.value);setGroup(null);}}>{groupStatuses.map(value => choice(value))}</select>
        </label>
        {(w.data as WorkspaceGroup[]).map(row => <div key={row.id} className="space-y-2 border-t pt-3 text-sm">
          <p>{row.route} · {workspaceDate(row.collection_date)} · {row.shipments} shipments</p>
          <Button variant="outline" onClick={async () => {
            setGroup(null);setOperationError('');
            const { data, error } = await rpc('collection_group_status',{p_run_id:row.id,p_status:groupStatus});
            if (error) setOperationError(error.message);
            else setGroup({id:row.id,status:groupStatus,preview:data});
          }}>Preview update</Button>
          {group?.id === row.id && <div className="flex flex-wrap items-center gap-2">
            <span>{group.preview.eligible} eligible · {group.preview.skipped} skipped</span>
            <Button disabled={w.busy || !group.preview.eligible} onClick={async () => {
              if (await w.execute('collection_group_status',{p_run_id:group.id,p_status:group.status,p_apply:true,p_expected_ids:group.preview.ids})) setGroup(null);
            }}>Confirm update</Button>
          </div>}
        </div>)}
      </CardContent></Card>}
      {w.view === 'missed' && w.data && <Card><CardContent className="space-y-3 p-5">
        {(w.data as WorkspaceMissed[]).map(row => <div key={row.id} className="space-y-2 border-t pt-3 text-sm">
          <p>{row.reference} · {row.route_name} · {workspaceDate(row.run_date)} · {row.failure_reason || 'Missed'}</p>
          <Button variant="outline" onClick={() => {setDate('');setMissedId(row.id);}}>Reschedule</Button>
          {missedId === row.id && <div className="flex flex-wrap gap-2">
            <Input aria-label="New collection date" className="w-auto" type="date" value={date} onChange={event => setDate(event.target.value)} />
            <Button disabled={w.busy || !date} onClick={async () => {
              if (await w.execute('admin_reschedule_collection',{p_stop_id:row.id,p_date:date})) setMissedId('');
            }}>Save new date</Button>
          </div>}
        </div>)}
      </CardContent></Card>}

      {['booking','quote','enquiry','support','unassigned','waiting'].includes(w.view) && w.data && <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card><CardContent className="space-y-2 p-4">
          <h2 className="font-semibold">{viewLabels[w.view]}</h2>
          {records.length === 0 && <p className="text-sm text-muted-foreground">No records in this view.</p>}
          {records.map(r => <div key={r.id} className="flex items-center gap-3 border-t">
            {w.view === 'booking' && ['pending','confirmed','booking confirmed'].includes(r.status?.toLowerCase()) &&
              <input aria-label={`Select ${r.label} for a run`} type="checkbox" checked={picked.includes(r.id)} onChange={e => setPicked(current => e.target.checked ? [...current,r.id] : current.filter(id => id !== r.id))} />}
            <button className="flex-1 p-2 text-left hover:bg-muted" onClick={() => selected(r)}>
              <span className="block font-medium">{r.label}</span>
              <span className="text-sm text-muted-foreground">{r.region || 'Needs assignment'} · {r.status} · {workspaceDate(r.created_at)}</span>
            </button>
          </div>)}
        </CardContent></Card>
        <div className="space-y-4">
          {w.view === 'booking' && picked.length > 0 && <Card><CardContent className="space-y-2 p-4">
            <h2 className="font-semibold">Plan collection run · {picked.length} selected</h2>
            {!routes.length && <Button variant="outline" onClick={() => void loadRunChoices()}>Load routes and drivers</Button>}
            {!!routes.length && <>
              <select aria-label="Run route" className={field} value={bookingRoute} onChange={e => setBookingRoute(e.target.value)}>{choice('', 'Choose route')}{routes.map(r => choice(r.route))}</select>
              <select aria-label="Run driver" className={field} value={driver} onChange={e => setDriver(e.target.value)}>{choice('', 'Choose driver')}{drivers.map(d => choice(d.id,d.label))}</select>
              <Input aria-label="Run date" type="date" value={date} onChange={e => setDate(e.target.value)} />
              <Button disabled={w.busy || !driver || !bookingRoute || !date} onClick={async () => {
                if (await w.execute('admin_plan_collection_run', { p_driver_id:driver,p_date:date,p_route:bookingRoute,p_shipment_ids:picked })) setPicked([]);
              }}>Save collection run</Button>
            </>}
          </CardContent></Card>}
          {record && <Card><CardContent className="space-y-3 p-5">
            <h2 className="font-semibold">{record.label}</h2>
            <p className="whitespace-pre-wrap text-sm">{record.body}</p>
            {record.contact && <p className="select-all text-sm">{record.contact}</p>}
            {record.responded_at && <p className="text-sm text-muted-foreground">First recorded response {workspaceTimestamp(record.responded_at)} · {record.responded_by || 'Staff'}</p>}
            {record.booking && <>
              <p className="text-sm">{[record.booking.pickup,record.booking.phone,record.booking.route].filter(Boolean).join(' · ')}</p>
              <p className="text-sm">{record.booking.invoice_number || 'Invoice draft'} · {workspaceMoney(record.booking.total,record.booking.currency)} · {workspaceMoney(record.booking.paid,record.booking.currency)} paid</p>
              {role === 'Company' && <Link className="block text-sm underline" to={`/shipment/${record.id}`}>Open shipment</Link>}
              {!record.booking.invoice_number && <Button disabled={w.busy} onClick={() => void finish('issue_shipment_invoice', { p_shipment_id:record.id })}>Issue saved invoice</Button>}
              {record.booking.invoice_number && <div className="flex flex-wrap gap-2">
                <Input aria-label="Payment amount" inputMode="decimal" placeholder="Amount received" value={amount} onChange={e => setAmount(e.target.value)} />
                <select aria-label="Payment method" className={field} value={method} onChange={e => setMethod(e.target.value)}>{['Bank Transfer','Cash','Other'].map(m => choice(m))}</select>
                <Button disabled={w.busy || !validAmount} onClick={() => {
                  paymentId.current ||= crypto.randomUUID();
                  void finish('record_invoice_payment', { p_shipment_id:record.id,p:{ id:paymentId.current,amount:Number(amount),method } });
                }}>Record payment</Button>
              </div>}
            </>}
            {role === 'Company' && <div className="flex gap-2">
              <select aria-label="Record region" className={field} value={assignment} onChange={e => setAssignment(e.target.value)}>{choice('UK')}{choice('Ireland')}</select>
              <Button variant="outline" disabled={w.busy} onClick={() => void action('assign_record', record.id, { kind:record.kind,region:assignment })}>Assign record</Button>
            </div>}
            {(record.kind === 'quote' || !record.responded_at) && <Textarea aria-label="Response note" value={note} onChange={e => setNote(e.target.value)} placeholder="Describe the review or response" />}
            {record.kind === 'quote' ? <>
              <Input aria-label="Quote amount" value={amount} inputMode="decimal" onChange={e => setAmount(e.target.value)} placeholder={`Quote amount (${currency})`} />
              <div className="flex flex-wrap gap-2">{[['approve','Issue quote'],['request_info','Request information'],['reject','Decline']].map(([id,label]) =>
                <Button key={id} variant={id === 'approve' ? 'default' : 'outline'} disabled={w.busy || !record.region || (id === 'approve' ? !validAmount : !note.trim())}
                  onClick={() => void finish('respond_custom_quote', { p_quote_id:record.id,p_action:id,p_amount:id === 'approve' ? Number(amount) : null,p_currency:currency,p_notes:note || null })}>{label}</Button>)}</div>
            </> : !record.responded_at && <Button disabled={w.busy || !note.trim()} onClick={() => void action('respond', record.id, { kind:record.kind,note })}>Record staff response</Button>}
          </CardContent></Card>}
        </div>
      </div>}
      {w.data && Array.isArray(w.data) && ['runs','groups','missed'].includes(w.view) && !w.data.length && <p className="text-sm text-muted-foreground">No records in this view.</p>}
      {w.data && Array.isArray(w.data) && w.view !== 'accounts' && <div className="flex gap-2">
        {w.page > 0 && <Button variant="outline" onClick={() => { setRecord(null); w.setPage(w.page - 1); }}>Previous page</Button>}
        {w.data.length === 50 && <Button variant="outline" onClick={() => { setRecord(null); w.setPage(w.page + 1); }}>Next page</Button>}
      </div>}
    </div>
  </main>;
}
