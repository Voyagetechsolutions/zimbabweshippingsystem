import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Alert } from '../lib/alerts';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { getInvoice, getPaymentSummary, hasIssuedInvoice, invoiceSymbol } from '../lib/invoice';
import type { Shipment } from '../lib/shipment';
import { colors, spacing } from '../theme';

/** Record money against the invoice without replacing shipment metadata. */
export default function RecordPaymentButton({ shipment, onSaved }: { shipment: Shipment; onSaved: () => void | Promise<void> }) {
  const { dashboardRole, canAccessFinance } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash on collection');
  const [date, setDate] = useState('');
  const [reference, setReference] = useState('');
  const [paymentId, setPaymentId] = useState('');
  if (!hasIssuedInvoice(shipment) || !(canAccessFinance || dashboardRole === 'admin' || dashboardRole === 'dispatcher')) return null;
  const invoice = getInvoice(shipment);
  const summary = getPaymentSummary(invoice);
  const button = { padding: spacing.md, backgroundColor: colors.primary, borderRadius: 10, marginVertical: 8 };
  const field = { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 12, marginBottom: 12, color: colors.text };
  const begin = () => {
    const today = new Date();
    setDate(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`);
    setAmount(''); setMethod('Cash on collection'); setReference('');
    // A retry corrects the same entry, rather than appending the same cash twice.
    setPaymentId(`${shipment.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    setOpen(true);
  };
  const save = async () => {
    if (busy) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0 || !method.trim()) return Alert.alert('Check payment', 'Enter a positive amount and payment method.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return Alert.alert('Check date', 'Use a valid date in YYYY-MM-DD format.');
    setBusy(true);
    try {
      const { error } = await supabase.rpc('record_invoice_payment', { p_shipment_id: shipment.id, p: { id: paymentId, amount: value, method: method.trim(), date, reference: reference.trim() } });
      if (error) throw error;
      setOpen(false);
      try {
        await onSaved();
        Alert.alert('Payment recorded', `${invoiceSymbol(invoice.currency)}${value.toFixed(2)} received by ${method}.`);
      } catch {
        Alert.alert('Payment recorded', 'The payment was saved, but the updated invoice could not be loaded. Refresh the screen; do not record this payment again.');
      }
    } catch (error: any) { Alert.alert('Could not record payment', error?.message || 'Please try again.'); }
    finally { setBusy(false); }
  };
  return <>
    <Pressable style={button} onPress={begin}><Text style={{ color: colors.white, fontWeight: '700', textAlign: 'center' }}>Record payment</Text></Pressable>
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => !busy && setOpen(false)}>
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#0008', padding: 20 }}>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.white, borderRadius: 16, maxHeight: '85%' }} contentContainerStyle={{ padding: 20 }}>
          <Text style={{ fontSize: 20, fontWeight: '700', marginBottom: 12 }}>Record payment</Text>
          <Text style={{ marginBottom: 16 }}>Invoice {invoice.invoiceNumber} · Balance {invoiceSymbol(invoice.currency)}{summary.balance.toFixed(2)}</Text>
          <Text>Amount received ({invoice.currency || 'GBP'})</Text><TextInput accessibilityLabel="Amount received" style={field} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} editable={!busy} />
          <Text>Payment method</Text><TextInput accessibilityLabel="Payment method" style={field} value={method} onChangeText={setMethod} editable={!busy} />
          <Text>Payment date (YYYY-MM-DD)</Text><TextInput accessibilityLabel="Payment date" style={field} value={date} onChangeText={setDate} editable={!busy} />
          <Text>Reference / receipt number (optional)</Text><TextInput accessibilityLabel="Payment reference" style={field} value={reference} onChangeText={setReference} editable={!busy} />
          <Pressable style={button} disabled={busy} onPress={save}><Text style={{ color: colors.white, textAlign: 'center', fontWeight: '700' }}>{busy ? 'Saving…' : 'Save payment'}</Text></Pressable>
          <Pressable style={{ padding: 14 }} disabled={busy} onPress={() => setOpen(false)}><Text style={{ textAlign: 'center' }}>Cancel</Text></Pressable>
        </ScrollView>
      </View>
    </Modal>
  </>;
}
