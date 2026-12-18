import LoyaltyAdminScreen from './LoyaltyAdminScreen';
import { randomUUID } from 'expo-crypto';
import React, { useRef, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { colors, spacing } from '../../theme';
import { Card } from '../../components/ui';
import { groupStatuses, type GroupPreview, type WorkspaceGroup, type WorkspaceMissed, overviewSections, viewLabels, workspaceDate, workspaceTimestamp, workspaceMoney, workspaceTitle, workspaceViews, type WorkspaceAccount, type WorkspaceRecord, type WorkspaceRole, type WorkspaceRun, type WorkspaceSchedule } from '../../../../src/utils/adminWorkspace';
import { useAdminWorkspace, type WorkspaceRpc } from '../../../../src/utils/useAdminWorkspace';

export const workspaceRpc: WorkspaceRpc = (name, args) => supabase.rpc(name, args);

function Chip({ label, onPress, selected, disabled }: { label: string; onPress: () => void; selected?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
    style={[styles.chip, selected && styles.selected, disabled && { opacity: 0.5 }]}>
    <Text style={[styles.label, selected && { color: '#fff' }]}>{label}</Text>
  </Pressable>;
}
function Entry({ label, value, onChangeText, numeric, multiline }: { label: string; value: string; onChangeText: (text: string) => void; numeric?: boolean; multiline?: boolean }) {
  return <TextInput accessibilityLabel={label} placeholder={label} value={value} onChangeText={onChangeText}
    placeholderTextColor={colors.textMuted} autoCapitalize="none" keyboardType={numeric ? 'decimal-pad' : 'default'}
    multiline={multiline} style={styles.input} />;
}

export default function AdminWorkspaceScreen({ role, openCompanyTools }: { role: WorkspaceRole; openCompanyTools?: () => void }) {
  const { signOut } = useAuth();
  const [showLoyalty, setShowLoyalty] = useState(false);
  const w = useAdminWorkspace(role, workspaceRpc);
  const [group, setGroup] = useState<{ id: string; status: string; preview: GroupPreview } | null>(null);
  const [groupStatus, setGroupStatus] = useState(groupStatuses[0]);
  const [missedId, setMissedId] = useState('');
  const [selected, setSelected] = useState<WorkspaceRecord | null>(null);
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const paymentId = useRef('');
  const [method, setMethod] = useState('Bank Transfer');
  const [region, setRegion] = useState('UK');
  const [email, setEmail] = useState('');
  const [date, setDate] = useState('');
  const [route, setRoute] = useState('');
  const [driver, setDriver] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [targets, setTargets] = useState<WorkspaceSchedule | null>(null);
  const [choicesError, setChoicesError] = useState('');
  const amountOK = Number.isFinite(Number(amount)) && Number(amount) > 0;
  const dateOK = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const finish = async (name: string, args: Record<string, unknown>) => {
    if (await w.execute(name, args)) { setSelected(null); setNote(''); setAmount(''); }
  };
  const action = (name: string, id: string | null, data: Record<string, unknown>) =>
    finish('regional_workspace_action', { p_action: name, p_id: id, p_data: data });
  const loadRunChoices = async () => {
    const { data, error } = await workspaceRpc('staff_regional_workspace', { p_view: 'schedule', p_region: w.region });
    setTargets(data);
    setChoicesError(error?.message ?? '');
  };
  const currency = selected?.region === 'Ireland' ? 'EUR' : 'GBP';

  if (showLoyalty) return <LoyaltyAdminScreen close={() => setShowLoyalty(false)} />;
  return <SafeAreaView style={styles.safe}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={!w.data && !w.error} onRefresh={w.refresh} />}>
      <Text accessibilityRole="header" style={styles.heading}>{workspaceTitle(role)}</Text>
      <View style={styles.row}>
        {openCompanyTools && <Chip label="Company operations" onPress={openCompanyTools} />}
        <Chip label="Loyalty Program" onPress={() => setShowLoyalty(true)} />
        <Chip label="Refresh" onPress={w.refresh} />
        <Chip label="Made by endonai" onPress={() => void Linking.openURL('https://endonai.com')} />
        <Chip label="Sign out" onPress={() => void signOut()} />
      </View>
      {role === 'Company' && <View style={styles.row}>
        {[null,'UK','Ireland'].map(value => <Chip key={value ?? 'overview'} label={value ?? 'Company overview'} selected={w.region === value}
          onPress={() => { setSelected(null);setGroup(null);setMissedId('');setChoicesError(''); setPicked([]); setTargets(null); setRoute(''); w.changeRegion(value); }} />)}
      </View>}
      <View style={styles.row}>{workspaceViews(role).map(view => <Chip key={view} label={viewLabels[view]} selected={w.view === view}
        onPress={() => { setSelected(null);setGroup(null);setMissedId('');setChoicesError(''); w.changeView(view); }} />)}</View>
      {!!w.error && <Text accessibilityRole="alert" style={styles.error}>{w.error}</Text>}
      {!!choicesError && <Text accessibilityRole="alert" style={styles.error}>{choicesError}</Text>}

      {w.view === 'overview' && w.data && overviewSections(w.data).map(section => <Card key={section.title} style={styles.card}>
        <Text style={styles.title}>{section.title}</Text>
        {section.rows.length ? section.rows.map((row,i) => <View style={styles.line} key={i}><Text style={styles.label}>{row.title}</Text><Text style={styles.body}>{row.body}</Text></View>)
          : <Text style={styles.body}>No records in this view.</Text>}
      </Card>)}

      {w.view === 'accounts' && w.data && <Card style={styles.card}>
        <Text style={styles.title}>Regional access</Text>
        <Text style={styles.body}>Assign a verified, dedicated sign-in account to a region.</Text>
        <Entry label="Account email" value={email} onChangeText={setEmail} />
        <View style={styles.row}>{['UK','Ireland'].map(value => <Chip key={value} label={value} selected={region === value} onPress={() => setRegion(value)} />)}</View>
        <Chip label="Assign access" disabled={w.busy || !email.trim()} onPress={() => void action('assign_account',null,{ email,region })} />
        {(w.data as WorkspaceAccount[]).map(account => <View key={account.id} style={styles.line}>
          <Text style={styles.label}>{account.email} · {account.region}</Text>
          <Chip label="Remove access" disabled={w.busy} onPress={() => void action('remove_account',null,{email:account.email})} />
        </View>)}
      </Card>}

      {w.view === 'schedule' && w.data && <Card style={styles.card}>
        <Text style={styles.title}>Published collection dates</Text>
        <View style={styles.row}>{(w.data as WorkspaceSchedule).routes.map(r => <Chip key={r.id} label={r.route} selected={route === r.id} onPress={() => setRoute(r.id)} />)}</View>
        <Entry label="Collection date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
        <Chip label="Publish date" disabled={w.busy || !dateOK || !route} onPress={() => void finish('admin_add_collection_date',{p_schedule_id:route,p_date:date})} />
        {(w.data as WorkspaceSchedule).dates.map(d => <Text key={d.id} style={styles.body}>{workspaceDate(d.pickup_on)} · {d.route}</Text>)}
      </Card>}

      {w.view === 'runs' && w.data && (w.data as WorkspaceRun[]).map(r => <Card key={r.id} style={styles.card}>
        <Text style={styles.title}>{r.route_name} · {workspaceDate(r.run_date)} · {r.run_type === 'delivery' ? 'Delivery' : 'Collection'}</Text>
        <Text style={styles.body}>{r.driver || 'Unassigned'} · {r.status} · {r.completed}/{r.stops} completed · {r.missed} missed</Text>
      </Card>)}
      {w.view === 'groups' && w.data && <>
        <View style={styles.row}>{groupStatuses.map(value => <Chip label={value} key={value} selected={value === groupStatus} onPress={() => {setGroupStatus(value);setGroup(null);}} />)}</View>
        {(w.data as WorkspaceGroup[]).map(row => <Card key={row.id} style={styles.card}>
          <Text style={styles.title}>{row.route} · {workspaceDate(row.collection_date)}</Text>
          <Text style={styles.body}>{row.shipments} shipments</Text>
          <Chip label="Preview update" onPress={async () => {
            setGroup(null);setChoicesError('');
            const {data,error}=await workspaceRpc('collection_group_status',{p_run_id:row.id,p_status:groupStatus});
            if(error) setChoicesError(error.message);
            else setGroup({id:row.id,status:groupStatus,preview:data});
          }} />
          {group?.id === row.id && <>
            <Text style={styles.body}>{group.preview.eligible} eligible · {group.preview.skipped} skipped</Text>
            <Chip label="Confirm update" disabled={w.busy || !group.preview.eligible} onPress={async () => {
              if(await w.execute('collection_group_status',{p_run_id:group.id,p_status:group.status,p_apply:true,p_expected_ids:group.preview.ids})) setGroup(null);
            }} />
          </>}
        </Card>)}
      </>}
      {w.view === 'missed' && w.data && (w.data as WorkspaceMissed[]).map(row => <Card key={row.id} style={styles.card}>
        <Text style={styles.title}>{row.reference}</Text>
        <Text style={styles.body}>{row.route_name} · {workspaceDate(row.run_date)} · {row.failure_reason || 'Missed'}</Text>
        <Chip label="Reschedule" onPress={() => {setDate('');setMissedId(row.id);}} />
        {missedId === row.id && <>
          <Entry label="New collection date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
          <Chip label="Save new date" disabled={w.busy || !dateOK} onPress={async () => {
            if(await w.execute('admin_reschedule_collection',{p_stop_id:row.id,p_date:date})) setMissedId('');
          }} />
        </>}
      </Card>)}
      {w.view === 'booking' && picked.length > 0 && <Card style={styles.card}>
        <Text style={styles.title}>Plan collection run · {picked.length} selected</Text>
        {!targets && <Chip label="Load routes and drivers" onPress={() => void loadRunChoices()} />}
        {targets && <>
          <View style={styles.row}>{targets.routes.map(r => <Chip key={r.id} label={r.route} selected={route === r.route} onPress={() => setRoute(r.route)} />)}</View>
          <View style={styles.row}>{targets.drivers.map(d => <Chip key={d.id} label={d.label} selected={driver === d.id} onPress={() => setDriver(d.id)} />)}</View>
          <Entry label="Run date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
          <Chip label="Save collection run" disabled={w.busy || !driver || !targets.routes.some(r => r.route === route) || !dateOK}
            onPress={async () => { if (await w.execute('admin_plan_collection_run',{p_driver_id:driver,p_route:route,p_shipment_ids:picked,p_date:date})) setPicked([]); }} />
        </>}
      </Card>}

      {selected && <Card style={styles.card}>
        <Text style={styles.title}>{selected.label}</Text>
        <Text selectable style={styles.body}>{selected.body}</Text>
        {!!selected.contact && <Text selectable style={styles.body}>{selected.contact}</Text>}
        {selected.responded_at && <Text style={styles.body}>First recorded response {workspaceTimestamp(selected.responded_at)} · {selected.responded_by || 'Staff'}</Text>}
        {selected.booking && <>
          <Text style={styles.body}>{[selected.booking.pickup,selected.booking.phone,selected.booking.route].filter(Boolean).join(' · ')}</Text>
          <Text style={styles.body}>{selected.booking.invoice_number || 'Invoice draft'} · {workspaceMoney(selected.booking.total,selected.booking.currency)} · {workspaceMoney(selected.booking.paid,selected.booking.currency)} paid</Text>
          {selected.booking.invoice_number ? <>
            <Entry label="Payment amount received" numeric value={amount} onChangeText={setAmount} />
            <View style={styles.row}>{['Bank Transfer','Cash','Other'].map(value => <Chip key={value} label={value} selected={method === value} onPress={() => setMethod(value)} />)}</View>
            <Chip label="Record payment" disabled={w.busy || !amountOK} onPress={() => {
              paymentId.current ||= randomUUID();
              void finish('record_invoice_payment',{p_shipment_id:selected.id,p:{id:paymentId.current,amount:Number(amount),method}});
            }} />
          </> : <Chip label="Issue saved invoice" disabled={w.busy} onPress={() => void finish('issue_shipment_invoice',{p_shipment_id:selected.id})} />}
        </>}
        {role === 'Company' && <View style={styles.row}>
          {['UK','Ireland'].map(value => <Chip key={value} label={value} selected={region === value} onPress={() => setRegion(value)} />)}
          <Chip label="Assign record" disabled={w.busy} onPress={() => void action('assign_record',selected.id,{kind:selected.kind,region})} />
        </View>}
        {(selected.kind === 'quote' || !selected.responded_at) && <Entry label="Describe the review or response" multiline value={note} onChangeText={setNote} />}
        {selected.kind === 'quote' ? <>
          <Entry label={`Quote amount (${currency})`} numeric value={amount} onChangeText={setAmount} />
          <View style={styles.row}>{[['approve','Issue quote'],['request_info','Request information'],['reject','Decline']].map(([id,label]) =>
            <Chip key={id} label={label} disabled={w.busy || !selected.region || (id === 'approve' ? !amountOK : !note.trim())}
              onPress={() => void finish('respond_custom_quote',{p_quote_id:selected.id,p_action:id,p_amount:id === 'approve' ? Number(amount) : null,p_currency:currency,p_notes:note || null})} />)}</View>
        </> : !selected.responded_at && <Chip label="Record staff response" disabled={w.busy || !note.trim()} onPress={() => void action('respond',selected.id,{kind:selected.kind,note})} />}
        <Chip label="Close details" onPress={() => setSelected(null)} />
      </Card>}

      {['booking','quote','enquiry','support','unassigned','waiting'].includes(w.view) && w.data && (w.data as WorkspaceRecord[]).map(r => <Card key={r.id} style={styles.card}>
        <Pressable accessibilityRole="button" onPress={() => {setSelected(r);paymentId.current='';setNote('');setAmount('');setRegion(r.region || 'UK');}}>
          <Text style={styles.title}>{r.label}</Text>
          <Text style={styles.body}>{r.region || 'Needs assignment'} · {r.status} · {workspaceDate(r.created_at)}</Text>
        </Pressable>
        {w.view === 'booking' && ['pending','confirmed','booking confirmed'].includes(r.status?.toLowerCase()) &&
          <Chip label="Select for run" selected={picked.includes(r.id)} onPress={() => setPicked(current => current.includes(r.id) ? current.filter(id => id !== r.id) : [...current,r.id])} />}
      </Card>)}
      {Array.isArray(w.data) && w.data.length === 0 && <Text style={styles.body}>No records in this view.</Text>}
      {Array.isArray(w.data) && w.view !== 'accounts' && <View style={styles.row}>
        {w.page > 0 && <Chip label="Previous page" onPress={() => {setSelected(null);w.setPage(w.page - 1);}} />}
        {w.data.length === 50 && <Chip label="Next page" onPress={() => {setSelected(null);w.setPage(w.page + 1);}} />}
      </View>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:colors.bg}, content:{padding:spacing.lg,gap:spacing.md},
  heading:{fontSize:26,fontWeight:'800',color:colors.text}, title:{fontSize:16,fontWeight:'800',color:colors.text},
  label:{fontSize:13,fontWeight:'700',color:colors.text}, body:{fontSize:13,color:colors.textMuted,lineHeight:20},
  chip:{padding:9,borderWidth:1,borderColor:colors.border,borderRadius:8,alignSelf:'flex-start'},
  selected:{backgroundColor:colors.primary,borderColor:colors.primary},
  row:{flexDirection:'row',flexWrap:'wrap',gap:8}, card:{gap:8}, line:{borderTopWidth:1,borderColor:colors.border,paddingTop:8},
  input:{borderWidth:1,borderColor:colors.border,borderRadius:8,color:colors.text,padding:10}, error:{color:colors.danger},
});
