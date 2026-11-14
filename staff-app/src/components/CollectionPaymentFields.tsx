import React, { forwardRef, useImperativeHandle, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../theme';

export type PaymentFieldsRef = { read: () => { amount: string; method: string }; clear: () => void; restore: (value:{amount:string;method:string}) => void };

// Keep every keystroke here. The handover screen includes cameras, photos and
// invoice totals and must not rerender or move the keyboard while money is typed.
export default forwardRef<PaymentFieldsRef, { locked: boolean; busy: boolean; onRecord: () => void; onFocus: () => void; onDraft?: (value:{amount:string;method:string}) => void }>(function CollectionPaymentFields({ locked, busy, onRecord, onFocus, onDraft }, ref) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash on collection');
  useImperativeHandle(ref, () => ({ read: () => ({ amount, method }), clear: () => { setAmount(''); onDraft?.({amount:'',method}); }, restore:value=>{setAmount(value.amount||'');setMethod(value.method||'Cash on collection');} }), [amount, method,onDraft]);
  return <View style={{ gap: 8 }}>
    <Text style={styles.label}>{locked ? 'Additional cash received' : 'Paid now (leave blank if nothing)'}</Text>
    <TextInput onFocus={onFocus} accessibilityLabel="Amount received" style={styles.input} value={amount} onChangeText={value=>{setAmount(value);onDraft?.({amount:value,method});}} keyboardType="decimal-pad" placeholder="0.00" editable={!busy} />
    <Text style={styles.label}>Payment method</Text>
    <TextInput onFocus={onFocus} accessibilityLabel="Payment method" style={styles.input} value={method} onChangeText={value=>{setMethod(value);onDraft?.({amount,method:value});}} editable={!busy} />
    {locked ? <Pressable accessibilityRole="button" style={[styles.button, (busy || !Number.isFinite(Number(amount)) || Number(amount) <= 0) && { opacity: .5 }]} disabled={busy || !Number.isFinite(Number(amount)) || Number(amount) <= 0} onPress={() => { Keyboard.dismiss(); onRecord(); }}><Text style={styles.buttonText}>{busy ? 'Saving payment…' : 'Record payment'}</Text></Pressable> : null}
  </View>;
});

const styles = StyleSheet.create({
  label: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, backgroundColor: colors.bg, padding: 12, color: colors.text, fontSize: 16, minHeight: 48 },
  button: { borderWidth: 1, borderColor: colors.primary, borderRadius: 6, padding: 14, alignItems: 'center' },
  buttonText: { color: colors.primary, fontWeight: '800' },
});
