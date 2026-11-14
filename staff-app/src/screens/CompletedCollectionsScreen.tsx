import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { colors, radius, spacing } from '../theme';
import { senderName, pickupAddress, shippedItems } from '../lib/shipment';
import { calculateTotals, invoiceSymbol } from '../lib/invoice';
import { loadCompletedCollections, readLocalCollectionRecovery, type CompletedCollection, type LocalCollectionRecovery } from '../lib/completedCollections';

export default function CompletedCollectionsScreen() {
  const { session } = useAuth();
  const [rows, setRows] = useState<CompletedCollection[]>([]);
  const [local, setLocal] = useState<Record<string, LocalCollectionRecovery>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [term, setTerm] = useState('');
  const [opened, setOpened] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true); setRows([]); setLocal({}); setError('');
    if (!session?.user.id) { setLoading(false); return; }
    void Promise.all([loadCompletedCollections(session.user.id), readLocalCollectionRecovery(session.user.id)])
      .then(([history, recovered]) => { if (active) { setRows(history); setLocal(recovered); } })
      .catch(e => { if (active) setError(e?.message || 'Could not open collected shipments.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [session?.user.id]));
  const refresh = async () => {
    if (!session?.user.id) return;
    setLoading(true); setError('');
    try { const [history, recovered] = await Promise.all([loadCompletedCollections(session.user.id), readLocalCollectionRecovery(session.user.id)]); setRows(history); setLocal(recovered); }
    catch (e: any) { setError(e?.message || 'Could not refresh collections.'); }
    finally { setLoading(false); }
  };
  const filtered = rows.filter(row => `${row.shipment.tracking_number} ${row.shipment.customer_reference} ${senderName(row.shipment)} ${row.runDate} ${row.routeName}`.toLowerCase().includes(term.trim().toLowerCase()));
  return <ScrollView style={styles.screen} contentContainerStyle={styles.body} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}>
    <Text style={styles.heading}>Completed collections</Text>
    <Text style={styles.help}>Your latest 500 collected shipments from runs in the last 90 days. Search a reference, customer, route or date.</Text>
    <TextInput accessibilityLabel="Search completed collections" style={styles.input} placeholder="Tracking number or 2026-10-18" value={term} onChangeText={setTerm} />
    <Text style={styles.help}>Pending prices and drafts belong to this device only. Use the original driver phone to check for amounts that never reached the office. Viewing these records does not change a collection, price or payment.</Text>
    {error ? <Text accessibilityRole="alert" style={styles.warning}>{error}</Text> : null}
    {loading ? <ActivityIndicator color={colors.primary} /> : null}
    {!loading && !error && !filtered.length ? <Text style={styles.help}>No completed collections match this search.</Text> : null}
    {filtered.map(row => {
      const meta = row.shipment.metadata || {}; const invoice = meta.invoice || {}; const collection = meta.driverCollection;
      const recovery = local[row.id]; const expanded = opened === row.id;
      const money = (value: unknown, currency?: string) => `${invoiceSymbol(currency || invoice.currency || 'GBP')}${Number(value || 0).toFixed(2)}`;
      return <View key={row.id} style={styles.card}>
        <Text style={styles.title}>{row.shipment.tracking_number}</Text><Text>{senderName(row.shipment)}</Text>
        <Text style={styles.help}>{row.runDate} - {row.routeName || 'Collection'} - Collected</Text>
        {collection ? <Text style={styles.price}>Saved collection price: {money(collection.total, collection.currency)}</Text> : <Text style={styles.warning}>No saved driver-price record</Text>}
        {recovery?.pending ? <Text style={styles.warning}>A pending price submission exists on this device.</Text> : recovery?.draft ? <Text style={styles.warning}>A local draft exists on this device.</Text> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`View collected shipment ${row.shipment.tracking_number}`} style={styles.button} onPress={() => setOpened(expanded ? null : row.id)}><Text style={styles.buttonText}>{expanded ? 'Hide collection details' : 'View collection and saved prices'}</Text></Pressable>
        {expanded ? <View style={styles.details}>
          {meta.collectionReceipt?.id?<Text selectable>Server completion receipt: {meta.collectionReceipt.id}</Text>:<Text style={styles.help}>Legacy collection copy; it can include later office amendments.</Text>}
          <Text>{pickupAddress(row.shipment)}</Text>
          {shippedItems(row.shipment).map((item,index) => <Text key={index}>{item.quantity} x {item.label}</Text>)}
          {Array.isArray(invoice.items) && invoice.items.length ? <>
            <Text style={styles.title}>{invoice.invoiceNumber ? `Office invoice ${invoice.invoiceNumber}` : 'Stored booking prices (not driver confirmed)'}</Text>
            {invoice.items.map((line: any,index: number) => <Text key={index}>{line.description || line.item} - {line.quantity} x {money(line.unitPrice)}</Text>)}
            <Text>Stored total: {money(calculateTotals(invoice).total)}</Text>
            {invoice.items.some((line: any) => Number(line.unitPrice || 0) === 0) ? <Text style={styles.warning}>Some items are unpriced. This stored total is incomplete.</Text> : null}
          </> : null}
          {recovery?.archives?.map((request:any,index:number)=><View key={index}><Text style={styles.warning}>Preserved rejected submission — not a confirmed charge</Text>{(request.invoice?.items||[]).map((item:any,i:number)=><Text key={i}>{item.description} × {item.quantity}: {item.unitPrice} each</Text>)}<Text>Payment entered: {request.invoice?.amountPaid||0} · {request.lastError}</Text></View>)}
          {recovery?.error ? <Text style={styles.warning}>{recovery.error}</Text> : null}
          {[['Pending submission', recovery?.pending?.invoice], ['Local draft', recovery?.draft]].map(([label,payload]: any) => payload ? <View key={label} style={styles.recovery}>
            <Text style={styles.title}>{label} on this device</Text>
            {(Array.isArray(payload.items) ? payload.items : []).map((line: any,index: number) => <Text key={index}>{line.description} - {line.quantity} x {money(line.unitPrice,payload.currency)}</Text>)}
            <Text>Local total: {money(calculateTotals(payload).total,payload.currency)}</Text>
            {payload.payment?.amount ? <Text>Payment entered in local draft: {money(payload.payment.amount,payload.currency)} · {payload.payment.method}</Text> : null}
            {payload.amountPaid !== undefined ? <Text>Payment entered in pending request: {money(payload.amountPaid,payload.currency)} - {payload.paymentMethod || 'Method not recorded'}</Text> : null}
            <Text style={styles.help}>Not proof of a server save. Keep this record and confirm it with the office before recording any amount again.</Text>
          </View> : null)}
          {!recovery?.pending && !recovery?.draft && !recovery?.error ? <Text style={styles.help}>No pending submission or draft found on this device for this collection. Signing in on another device cannot retrieve the original phone's local data.</Text> : null}
        </View> : null}
      </View>;
    })}
  </ScrollView>;
}
const styles = StyleSheet.create({ screen: { flex:1, backgroundColor:colors.bg }, body:{padding:spacing.md,gap:spacing.sm}, heading:{fontSize:23,fontWeight:'800',color:colors.text},title:{fontSize:15,fontWeight:'700',color:colors.text},help:{fontSize:13,color:colors.textMuted,lineHeight:19},input:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:radius.md,padding:12,color:colors.text},card:{backgroundColor:colors.surface,borderRadius:radius.md,borderWidth:1,borderColor:colors.border,padding:spacing.md,gap:8},price:{color:colors.primary,fontWeight:'700'},warning:{color:'#8a5b00',fontSize:13,lineHeight:19},button:{padding:12,borderWidth:1,borderColor:colors.primary,borderRadius:radius.md},buttonText:{color:colors.primary,fontWeight:'700'},details:{gap:8,paddingTop:8},recovery:{padding:12,borderWidth:1,borderColor:'#d6aa50',borderRadius:radius.md,gap:6} });
