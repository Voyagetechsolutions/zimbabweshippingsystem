import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { colors } from '../../theme';

type Refund = { shipmentId: string; reference: string; amount: number; currency: string };
type Customer = { id: string; full_name: string; email: string; joined_at: string | null; stamps: number; rewards: number; pending_refunds: Refund[] };

export default function LoyaltyAdminScreen({ close }: { close?: () => void }) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [refund, setRefund] = useState<Refund | null>(null);
  const [reference, setReference] = useState('');
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    void supabase.rpc('loyalty_admin', { p_search: search, p_offset: page * 50 }).then(({ data, error }) => {
      if (!active) return;
      setError(error?.message || '');
      setCustomers(data || []);
      setBusy(false);
    });
    return () => { active = false; };
  }, [page, revision, search]);
  async function recordRefund() {
    if (!refund) return;
    setBusy(true);
    const { error } = await supabase.rpc('loyalty_record_refund', { p_shipment_id: refund.shipmentId, p_reference: reference });
    setError(error?.message || '');
    setBusy(false);
    if (!error) { setRefund(null); setReference(''); setRevision(value => value + 1); }
  }
  const button = (label: string, onPress: () => void, disabled = false) => <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[styles.button, disabled && { opacity: 0.45 }]}><Text style={styles.buttonText}>{label}</Text></Pressable>;
  const find = () => { setPage(0); setSearch(text.trim()); setRevision(value => value + 1); };
  return <SafeAreaView style={styles.screen} edges={close ? ['top', 'bottom'] : ['bottom']}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    {close && button('Back to workspace', close)}
    <Text accessibilityRole="header" style={styles.title}>Loyalty Program</Text>
    <Text style={styles.body}>Search customers by name or email to see enrolment, stamps and rewards.</Text>
    <TextInput style={styles.input} accessibilityLabel="Search customers" placeholder="Name or email" placeholderTextColor={colors.textMuted}
      value={text} onChangeText={setText} onSubmitEditing={find} autoCapitalize="none" returnKeyType="search" />
    <View style={styles.row}>{button('Search', find, busy)}{button('Refresh', () => setRevision(value => value + 1), busy)}</View>
    {!!error && <Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
    {refund && <View style={styles.card}>
      <Text style={styles.name}>Record refund for {refund.reference}</Text>
      <Text style={styles.body}>Send the refund through the original payment method, then record its reference here.</Text>
      <TextInput accessibilityLabel="Refund reference" style={styles.input} value={reference} onChangeText={setReference} />
      <View style={styles.row}>{button('Cancel', () => { setRefund(null); setReference(''); }, busy)}{button('Record refund', () => void recordRefund(), busy || reference.trim().length < 3)}</View>
    </View>}
    {!customers.length && <Text style={styles.body}>{busy ? 'Loading customers…' : 'No customers found.'}</Text>}
    {customers.map(customer => <View key={customer.id} style={styles.card}>
      <Text style={styles.name}>{customer.full_name || customer.email}</Text>
      {customer.full_name && <Text style={styles.body}>{customer.email}</Text>}
      <Text style={styles.body}>{!customer.joined_at ? 'Not enrolled' : customer.stamps === 5 ? '20% reward ready' : `${customer.stamps} of 5 stamps`}{customer.joined_at ? ` · ${customer.rewards} redeemed` : ''}</Text>
      {customer.pending_refunds.map(item => <View key={item.shipmentId} style={styles.row}>
        <Text style={styles.body}>{item.reference} · {item.currency} {Number(item.amount).toFixed(2)} refund due</Text>
        {button('Record refund', () => { setReference(''); setRefund(item); }, busy)}
      </View>)}
    </View>)}
    <View style={styles.row}>{button('Previous', () => setPage(value => value - 1), busy || page === 0)}<Text style={styles.body}>Page {page + 1}</Text>{button('Next', () => setPage(value => value + 1), busy || customers.length < 50)}</View>
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, content: { padding: 18, gap: 12 }, title: { fontSize: 26, fontWeight: '800', color: colors.text },
  body: { color: colors.textMuted, lineHeight: 20 }, name: { color: colors.text, fontWeight: '800', fontSize: 16 }, row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  card: { borderRadius: 12, backgroundColor: colors.surface, padding: 14, gap: 6, borderWidth: 1, borderColor: colors.border },
  input: { padding: 12, borderColor: colors.border, borderWidth: 1, borderRadius: 9, color: colors.text, minHeight: 46 },
  button: { backgroundColor: colors.primary, borderRadius: 8, padding: 10, alignSelf: 'flex-start' }, buttonText: { color: '#fff', fontWeight: '700' },
});
