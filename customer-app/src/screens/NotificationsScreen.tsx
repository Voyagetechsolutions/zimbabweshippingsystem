import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { registerPhoneNotifications, supportsPhoneNotifications } from '../lib/phoneNotifications';
import { useAuth } from '../context/AuthContext';
import { useAppTheme } from '../context/ThemeContext';
import { spacing, radius } from '../theme';

type Notice = { id: string; title: string; message: string; type: string; related_id: string | null; is_read: boolean; created_at: string };
const preferences = [
  ['schedule', 'Collection schedules', true],
  ['shipment', 'Shipment progress', true],
  ['finance', 'Invoices and payments', true],
  ['promotion', 'Promotions and offers', false],
] as const;

export default function NotificationsScreen() {
  const navigation = useNavigation<any>();
  const { params } = useRoute<any>();
  const { session, profile, refreshProfile } = useAuth();
  const { palette } = useAppTheme();
  const userId = session?.user.id;
  const [rows, setRows] = useState<Notice[]>([]);
  const [selected, setSelected] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [phoneEnabled, setPhoneEnabled] = useState(false);
  const [message, setMessage] = useState('');
  const prefs = profile?.notification_preferences || {};

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from('notifications')
      .select('id,title,message,type,related_id,is_read,created_at')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(100);
    if (error) setMessage('Could not load notifications. Pull down to try again.');
    else setRows(data || []);
    setLoading(false);
  }, [userId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      void load();
      void registerPhoneNotifications().then(setPhoneEnabled).catch(() => setPhoneEnabled(false));
    };
    refresh();
    const state = AppState.addEventListener('change', value => { if (value === 'active') refresh(); });
    const channel = supabase.channel(`customer-notifications-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => { void load(); })
      .subscribe();
    return () => { state.remove(); void supabase.removeChannel(channel); };
  }, [load, userId]);

  const open = useCallback(async (notice: Notice) => {
    setSelected(notice);
    if (notice.is_read) return;
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', notice.id);
    if (!error) setRows(current => current.map(row => row.id === notice.id ? { ...row, is_read: true } : row));
  }, []);

  const notificationId = params?.notificationId;
  useEffect(() => {
    if (!userId || !notificationId) return;
    let active = true;
    void supabase.from('notifications').select('*').eq('user_id', userId).eq('id', notificationId).maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (data) void open(data);
        else setMessage(error ? 'Could not open this notification. Try again from the inbox.' : 'This notification is unavailable.');
        navigation.setParams({ notificationId: undefined });
      });
    return () => { active = false; };
  }, [navigation, notificationId, open, userId]);

  const toggle = async (key: string, value: boolean) => {
    setSaving(true);
    setMessage('');
    try {
      const { error } = await supabase.from('profiles').update({ notification_preferences: { ...prefs, [key]: value } }).eq('id', userId);
      if (error) throw error;
      await refreshProfile();
    } catch {
      setMessage('Could not save your notification preference. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const enablePhone = async () => {
    setSaving(true);
    setMessage('');
    try {
      const enabled = await registerPhoneNotifications(true);
      setPhoneEnabled(enabled);
      if (!enabled) setMessage('Allow notifications for Zimbabwe Shipping in your phone settings to receive alerts.');
    } catch {
      setMessage('Could not enable phone notifications. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const destination = selected?.type === 'schedule' ? 'Collection schedule'
    : selected?.type === 'schedule_booking' || selected?.type === 'shipment' ? 'Shipment'
    : selected?.type === 'finance' ? 'Invoices and payments'
    : selected?.type === 'quote' ? 'Saved quotes' : null;
  const viewRelated = () => {
    if (!selected) return;
    setSelected(null);
    if (selected.type === 'schedule') navigation.navigate('Tabs', { screen: 'Schedule' });
    else if ((selected.type === 'shipment' || selected.type === 'schedule_booking') && selected.related_id) navigation.navigate('ShipmentDetail', { id: selected.related_id });
    else if (selected.type === 'finance') navigation.navigate('Billing');
    else if (selected.type === 'quote') navigation.navigate('SavedQuotes');
  };

  return (
    <SafeAreaView style={[s.safe, { backgroundColor: palette.bg }]}>
      <View style={s.header}>
        <Pressable accessibilityLabel="Back" onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={22} color={palette.text} /></Pressable>
        <Text style={[s.title, { color: palette.text }]}>Notifications</Text>
      </View>
      <ScrollView contentContainerStyle={s.body} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => { setLoading(true); setMessage(''); void load(); }} />}>
        {!userId ? <Text style={{ color: palette.textMuted }}>Sign in to see your notifications.</Text> : <>
          <View style={[s.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[s.section, { color: palette.text }]}>Notification preferences</Text>
            {preferences.map(([key, label, fallback]) => (
              <View key={key} style={s.pref}>
                <Text style={[s.label, { color: palette.text }]}>{label}</Text>
                <Switch accessibilityLabel={label} disabled={saving} value={Boolean(prefs[key] ?? fallback)} onValueChange={value => void toggle(key, value)} trackColor={{ true: palette.green }} />
              </View>
            ))}
            {supportsPhoneNotifications && (
              <Pressable disabled={saving || phoneEnabled} onPress={() => void enablePhone()}>
                <Text style={[s.label, { color: palette.green }]}>{phoneEnabled ? 'Phone alerts enabled' : 'Enable phone alerts'}</Text>
              </Pressable>
            )}
          </View>
          {message ? <Text accessibilityRole="alert" style={{ color: palette.textMuted }}>{message}</Text> : null}
          {loading ? <ActivityIndicator color={palette.green} /> : rows.length ? rows.map(row => (
            <Pressable key={row.id} onPress={() => void open(row)} style={[s.notification, { backgroundColor: palette.surface, borderColor: row.is_read ? palette.border : palette.green }]}>
              <Ionicons name={row.type.startsWith('schedule') ? 'calendar-outline' : row.type === 'promotion' ? 'pricetag-outline' : 'notifications-outline'} size={21} color={palette.green} />
              <View style={{ flex: 1 }}>
                <Text style={[s.section, { color: palette.text }]}>{row.title}</Text>
                <Text numberOfLines={2} style={{ color: palette.textMuted }}>{row.message}</Text>
                <Text style={[s.date, { color: palette.textFaint }]}>{new Date(row.created_at).toLocaleString()}</Text>
              </View>
            </Pressable>
          )) : <Text style={[s.empty, { color: palette.textMuted }]}>Collection updates, messages and offers will appear here.</Text>}
        </>}
      </ScrollView>
      <Modal visible={Boolean(selected)} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSelected(null)}>
        <SafeAreaView style={[s.safe, { backgroundColor: palette.bg }]}>
          <View style={s.header}>
            <Pressable onPress={() => setSelected(null)} accessibilityLabel="Close message"><Ionicons name="close" size={24} color={palette.text} /></Pressable>
            <Text style={[s.title, { color: palette.text }]}>Message</Text>
          </View>
          <ScrollView contentContainerStyle={s.body}>
            <Text style={[s.title, { color: palette.text }]}>{selected?.title}</Text>
            <Text selectable style={[s.message, { color: palette.text }]}>{selected?.message}</Text>
            {destination ? <Pressable onPress={viewRelated}><Text style={[s.section, { color: palette.green }]}>View {destination.toLowerCase()}</Text></Pressable> : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: spacing.lg },
  title: { fontSize: 20, fontWeight: '800' },
  body: { padding: spacing.lg, paddingTop: 0, gap: spacing.sm },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  section: { fontSize: 14, fontWeight: '800', marginBottom: 4 },
  pref: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5 },
  label: { fontSize: 13, fontWeight: '600' },
  notification: { flexDirection: 'row', gap: spacing.md, borderWidth: 1, borderRadius: radius.md, padding: spacing.md },
  message: { fontSize: 15, lineHeight: 23 },
  date: { fontSize: 10, marginTop: 4 },
  empty: { fontSize: 13, textAlign: 'center', padding: 24 },
});
