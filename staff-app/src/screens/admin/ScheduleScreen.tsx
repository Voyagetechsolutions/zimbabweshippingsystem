import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, SectionList, Pressable, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
// Alert via lib/alerts: identical to the native dialog for three buttons or
// fewer, but visible on web and scrollable when Android would drop the rest.
import { Alert } from '../../lib/alerts';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { colors, radius, spacing } from '../../theme';

interface ScheduleRow {
  id: string;
  route: string;
  pickup_date: string;
  country: string | null;
  areas: string[];
}

export default function ScheduleScreen() {
  const [dates,setDates]=useState<any[]>([]);
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dateValue, setDateValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const { data, error } = await supabase
      .from('collection_schedules')
      .select('id, route, pickup_date, country, areas')
      .order('country')
      .order('route');
    if (error) {
      setError(error.message);
      return;
    }
    const options=await supabase.from('route_collection_dates').select('id,schedule_id,pickup_on,collection_periods(name)').eq('published',true).is('deleted_at',null).gte('pickup_on',new Date().toISOString().slice(0,10)).order('pickup_on');
    if(options.error)setError(options.error.message);else setDates(options.data||[]);
    setRows((data as ScheduleRow[]) || []);
  }, []);

  useEffect(() => { (async () => { setLoading(true); await load(); setLoading(false); })(); }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const sections = useMemo(() => {
    const byCountry = new Map<string, ScheduleRow[]>();
    for (const r of rows) {
      const key = r.country || 'Other';
      if (!byCountry.has(key)) byCountry.set(key, []);
      byCountry.get(key)!.push(r);
    }
    return Array.from(byCountry.entries()).map(([title, data]) => ({ title, data }));
  }, [rows]);

  const saveDate = async (row: ScheduleRow) => {
    setSaving(true);
    try {
      const {error}=await supabase.rpc('admin_add_collection_date',{p_schedule_id:row.id,p_date:dateValue.trim()});
      if(error)throw error;
      await load();
      setEditingId(null);
    } catch (e: any) {
      Alert.alert('Save failed', e?.message || 'Could not publish the date');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>;

  return (
    <SectionList
      style={styles.safe}
      sections={sections}
      keyExtractor={(r) => r.id}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Collection schedule</Text>
            <Text style={styles.subtitle}>{rows.length} live route{rows.length === 1 ? '' : 's'} from the website schedule</Text>
          </View>
          <Pressable style={styles.refreshButton} onPress={refresh} disabled={refreshing}>
            {refreshing ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="refresh" size={18} color={colors.primary} />}
          </Pressable>
          {error ? (
            <View style={styles.errorCard}>
              <Ionicons name="alert-circle-outline" size={19} color={colors.danger} />
              <View style={{ flex: 1 }}>
                <Text style={styles.errorTitle}>Schedule could not load</Text>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            </View>
          ) : null}
        </View>
      }
      renderSectionHeader={({ section }) => <Text style={styles.group}>{section.title}</Text>}
      ListEmptyComponent={<Text style={styles.empty}>No collection schedules</Text>}
      stickySectionHeadersEnabled={false}
      renderItem={({ item }) => {
        const editing = editingId === item.id;
        return (
          <View style={styles.card}>
            <View style={styles.top}>
              <Text style={styles.route}>{item.route}</Text>
              {!editing && (
                <Pressable onPress={() => { setEditingId(item.id); setDateValue(''); }}>
                  <Text style={styles.editLink}>Add date</Text>
                </Pressable>
              )}
            </View>
            {editing ? (
              <View style={styles.editRow}>
                <TextInput
                  style={styles.input} value={dateValue} onChangeText={setDateValue}
                  placeholder="YYYY-MM-DD" placeholderTextColor={colors.textFaint} autoFocus
                />
                <Pressable style={[styles.saveBtn, saving && { opacity: 0.6 }]} onPress={() => saveDate(item)} disabled={saving}>
                  {saving ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.saveText}>Save</Text>}
                </Pressable>
                <Pressable style={styles.cancelBtn} onPress={() => setEditingId(null)}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
              </View>
            ) : (
              <View>{dates.filter(d=>d.schedule_id===item.id).map(d=><Text key={d.id} style={styles.date}>{d.pickup_on} · {d.collection_periods?.name}</Text>)}{!dates.some(d=>d.schedule_id===item.id)?<Text style={styles.date}>No upcoming dates published</Text>:null}</View>
            )}

            {item.areas?.length ? <Text style={styles.areas} numberOfLines={2}>Areas: {item.areas.join(', ')}</Text> : null}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  list: { padding: spacing.lg, paddingBottom: 48 },
  header: { marginBottom: spacing.md, gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 12.5, color: colors.textMuted, marginTop: 3 },
  refreshButton: { position: 'absolute', right: 0, top: 0, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  errorCard: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', padding: spacing.md, borderWidth: 1, borderColor: '#fecaca', borderRadius: radius.md, backgroundColor: '#fff1f2' },
  errorTitle: { fontSize: 13, fontWeight: '800', color: colors.danger },
  errorText: { fontSize: 11.5, lineHeight: 16, color: '#991b1b', marginTop: 2 },
  group: {
    fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase',
    letterSpacing: 0.5, marginTop: spacing.md, marginBottom: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm, gap: 4,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  route: { fontSize: 14, fontWeight: '700', color: colors.text },
  editLink: { fontSize: 12, fontWeight: '700', color: colors.primary },
  date: { fontSize: 13, color: colors.textMuted },
  dateValue: { color: colors.text, fontWeight: '600' },
  areas: { fontSize: 12, color: colors.textFaint },
  editRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  input: {
    flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm,
    paddingHorizontal: spacing.md, paddingVertical: 8, fontSize: 13, color: colors.text, backgroundColor: colors.bg,
  },
  saveBtn: { backgroundColor: colors.primary, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 9 },
  saveText: { color: colors.white, fontWeight: '700', fontSize: 12 },
  cancelBtn: { paddingHorizontal: 6 },
  cancelText: { color: colors.textMuted, fontWeight: '600', fontSize: 12 },
  empty: { textAlign: 'center', color: colors.textMuted, paddingVertical: 40 },
});
