import React,{useEffect,useRef,useState} from 'react';
import {supabase} from '@/integrations/supabase/client';
import {useSuperAdmin} from '@/hooks/useSuperAdmin';
import {activityFilters,auditCsv,auditSourceLabel,type ActivityReport,type AuditAccount} from '@/utils/companyAudit';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';

export default function CompanyActivity(){
 const {allowed,loading}=useSuperAdmin();
 const [report,setReport]=useState<ActivityReport|null>(null),[accounts,setAccounts]=useState<AuditAccount[]>([]);
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[actor,setActor]=useState(''),[entity,setEntity]=useState(''),[action,setAction]=useState(''),[source,setSource]=useState(''),[search,setSearch]=useState('');
 const [offset,setOffset]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[opened,setOpened]=useState<string|null>(null);
 const [target,setTarget]=useState(''),[reason,setReason]=useState(''),[accessMessage,setAccessMessage]=useState('');
 const request=useRef(0);const rpc=supabase.rpc.bind(supabase) as any;
 const load=async(start=0)=>{const seq=++request.current;setBusy(true);setError('');try{
 const r=await rpc('company_activity',activityFilters(from,to,actor,entity,action,source,search,start));if(r.error)throw r.error;
 if(seq===request.current){setReport(r.data);setOffset(start);}
 }catch(e:any){if(seq===request.current){setReport(null);setError(e.message||'Could not load activity.');}}finally{if(seq===request.current)setBusy(false);}};
 const loadAccounts=async()=>{const r=await rpc('company_audit_accounts');if(r.error)throw r.error;setAccounts(r.data||[]);};
 useEffect(()=>{if(allowed){void load();void loadAccounts().catch(e=>setError(e.message));}else{setReport(null);setAccounts([]);}},[allowed]);
 const changeAccess=async(enabled:boolean)=>{setError('');setAccessMessage('');if(!target||reason.trim().length<8){setError('Super admin access: select an account and enter a clear reason (at least 8 characters).');return;}
 setBusy(true);try{const r=await rpc('set_super_admin_access',{p_user_id:target,p_enabled:enabled,p_reason:reason.trim()});if(r.error)throw r.error;setReason('');setAccessMessage(enabled?'Super admin access granted.':'Super admin access removed. The account retains its ordinary admin role.');await loadAccounts();await load(offset);}catch(e:any){setError(e.message);setBusy(false);}};
 const exportPage=async(evidence=false)=>{if(!report)return;setBusy(true);try{
 const r=await rpc('record_company_audit_access',{p_action:'AUDIT_EXPORT'});if(r.error)throw r.error;
 let content=auditCsv(report.rows),extension='csv',type='text/csv;charset=utf-8;';
 if(evidence){const payload={generatedAt:new Date().toISOString(),filters:activityFilters(from,to,actor,entity,action,source,search,offset),rows:report.rows};const canonical=JSON.stringify(payload);const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));content=JSON.stringify({format:'Zimbabwe Shipping audit evidence v1',sha256:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join(''),payload},null,2);extension='json';type='application/json';}
 const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=`company-activity-current-page.${extension}`;a.click();URL.revokeObjectURL(url);
 }catch(e:any){setError(e.message);}finally{setBusy(false);}};
 if(loading)return <p>Checking super admin access…</p>;
 if(!allowed)return <p>Super admin access is required to view company activity.</p>;
 const selectClass='h-10 rounded-md border bg-background px-3 text-sm w-full';
 return <div className="space-y-5 max-w-7xl"><div><h2 className="text-xl font-semibold">Company activity</h2><p className="text-sm text-muted-foreground mt-1">Who changed what, and when. Times use your device’s time zone. Audit records cannot be edited or deleted in the apps.</p></div>
 <form onSubmit={e=>{e.preventDefault();void load();}} className="rounded-lg border bg-card p-4 space-y-3"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
 <label className="text-sm">From<Input aria-label="From date" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-sm">Through<Input aria-label="Through date" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
 <label className="text-sm">Person<select aria-label="Person" className={selectClass} value={actor} onChange={e=>setActor(e.target.value)}><option value="">Everyone / services</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name||a.email} ({a.role})</option>)}</select></label>
 <label className="text-sm">Source<select aria-label="Source" className={selectClass} value={source} onChange={e=>setSource(e.target.value)}><option value="">All sources</option><option value="database">Server changes</option><option value="authentication">Sign-in service</option><option value="legacy">Earlier records</option></select></label>
 <label className="text-sm">Area<Input aria-label="Area" placeholder="e.g. public.shipments" value={entity} onChange={e=>setEntity(e.target.value)}/></label><label className="text-sm">Action<Input aria-label="Action" placeholder="e.g. UPDATE or login" value={action} onChange={e=>setAction(e.target.value)}/></label>
 <label className="text-sm sm:col-span-2">Search<Input aria-label="Search activity" placeholder="Tracking number, person, record ID or changed value" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
 <div className="flex gap-2 flex-wrap"><Button disabled={busy} type="submit">{busy?'Loading…':'Apply filters / refresh'}</Button><Button variant="outline" type="button" disabled={busy||!report?.rows.length} onClick={()=>void exportPage()}>Export this page</Button><Button variant="outline" type="button" disabled={busy||!report?.rows.length} onClick={()=>void exportPage(true)}>Download evidence (JSON)</Button></div></form>
 {error?<p role="alert" className="text-sm border-l-2 border-amber-500 pl-3">{error}</p>:null}
 {report?<><p className="text-sm text-muted-foreground">{report.total} records · Showing {report.total?offset+1:0}–{Math.min(offset+50,report.total)}. Capture started {report.capture_started_at?new Date(report.capture_started_at).toLocaleString():'recently'}.</p>
 <div className="space-y-2">{!report.rows.length?<p>No activity matches these filters.</p>:report.rows.map(r=><article key={`${r.source}-${r.id}`} className="rounded-lg border bg-card p-4"><div className="flex flex-wrap justify-between gap-2"><strong>{r.actor_name||r.actor_kind} · {r.action}</strong><time className="text-sm text-muted-foreground">{new Date(r.occurred_at).toLocaleString()}</time></div><p className="text-sm mt-1">{r.entity_type} · {r.entity_id||'System event'}</p><p className="text-xs text-muted-foreground mt-1">{auditSourceLabel(r.source)} · {r.actor_role||r.actor_kind}{r.changed_fields.length?` · Changed: ${r.changed_fields.join(', ')}`:''}</p>
 <Button variant="ghost" size="sm" onClick={()=>setOpened(opened===r.id?null:r.id)}>View details</Button>{opened===r.id?<div className="space-y-2 mt-2 text-xs"><p>Actor ID: {r.actor_id||'No authenticated user recorded'} · Transaction: {r.transaction_id||'Unavailable'}</p><div className="grid gap-3 md:grid-cols-2">{[['Before',r.before_data],['After / event details',r.after_data]].map(([label,value])=><div key={String(label)}><strong>{String(label)}</strong><pre className="overflow-auto max-h-96 rounded bg-muted p-3 mt-1 whitespace-pre-wrap break-all">{value==null?'Not recorded':JSON.stringify(value,null,2)}</pre></div>)}</div></div>:null}</article>)}</div>
 <div className="flex items-center gap-3"><Button variant="outline" disabled={busy||offset===0} onClick={()=>void load(Math.max(0,offset-50))}>Previous</Button><Button variant="outline" disabled={busy||offset+50>=report.total} onClick={()=>void load(offset+50)}>Next</Button></div>
 <details className="rounded-lg border p-4 text-sm"><summary>Logging coverage ({report.tables?.length||0} tables)</summary><p className="mt-2">Server records committed changes across the website, customer app, staff app and background jobs. Earlier logs and retained authentication events are included. Passwords, tokens and secret values are redacted. Anonymous and backend actions may have no named person. Failed transactions, offline activity that never reached the server, page views and infrastructure errors are not captured by these database change logs.</p><p className="mt-2 break-words">{report.tables?.join(', ')}</p></details></>:null}
 <section className="rounded-lg border bg-card p-4 space-y-3"><h3 className="font-semibold">Super admin access</h3><p className="text-sm text-muted-foreground">Super admins have full admin access and can inspect company logs. Every grant or removal is logged. The last active super admin is protected.</p>
 <ul className="text-sm space-y-1">{accounts.filter(a=>a.super_admin).map(a=><li key={a.id}>{a.name||a.email} · {a.email}</li>)}</ul>
 <label className="text-sm block">Account<select aria-label="Super admin account" className={selectClass} value={target} onChange={e=>setTarget(e.target.value)}><option value="">Select an existing active account</option>{accounts.filter(a=>a.active!==false).map(a=><option key={a.id} value={a.id}>{a.name||a.email} · {a.email}{a.super_admin?' · Super admin':''}</option>)}</select></label>
 <label className="text-sm block">Reason<Input aria-label="Access change reason" value={reason} onChange={e=>setReason(e.target.value)} placeholder="Why this access is needed or being removed"/></label>
 <div className="flex gap-2"><Button disabled={busy||!target||accounts.find(a=>a.id===target)?.super_admin} onClick={()=>void changeAccess(true)}>Grant super admin</Button><Button variant="outline" disabled={busy||!accounts.find(a=>a.id===target)?.super_admin} onClick={()=>void changeAccess(false)}>Remove super admin</Button></div>{accessMessage?<p role="status" className="text-sm">{accessMessage}</p>:null}</section></div>;
}
