import { collectionSelectionChanged, useBookingCollections, validPickupPostcode } from '../../../../src/utils/bookingCollections';
import CollectionChoice from '../../components/CollectionChoice';
import { catalogueUnitPrice } from '../../../../src/utils/cataloguePricing';
import { LEGAL_VERSION, PUBLIC_WEBSITE } from '../../../../src/utils/serviceAccess';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAdminRegion } from '../../context/AdminRegionContext';
import { Linking, View, Text, TextInput, Pressable, ScrollView, StyleSheet, ActivityIndicator, Switch } from 'react-native';
// Alert via lib/alerts: identical to the native dialog for three buttons or
// fewer, but visible on web and scrollable when Android would drop the rest.
import { Alert } from '../../lib/alerts';
import { supabase } from '../../lib/supabase';
import { colors, radius, spacing } from '../../theme';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useStaffBusinessConfig } from '../../lib/businessConfig';

const loadBookingCollections = (country: string, postcode: string, city: string) =>
  supabase.rpc('booking_collection_options', { p_country: country, p_postcode: postcode, p_city: city });

function trackingNumber() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let r = 'ZS-';
  for (let i = 0; i < 8; i++) r += chars.charAt(Math.floor(Math.random() * chars.length));
  return r;
}

/**
 * Details carried over when booking for a customer already on file.
 *
 * Everything is optional: the screen is still opened cold from the More menu
 * for a genuinely new customer.
 */
export type BookingPrefill = {
  customerId?: string | null;
  senderName?: string; senderEmail?: string; senderPhone?: string; senderCountry?: string;
  senderAddress?: string; senderCity?: string; senderPostcode?: string;
  recipientName?: string; recipientPhone?: string; recipientAddress?: string; recipientCity?: string;
  items?: Array<{ description?: string; quantity?: number; unitPrice?: number }>;
  goodsDescription?: string;
};

export default function ManualBookingScreen() {
  const navigation = useNavigation<any>();
  const prefill = ((useRoute().params || {}) as { prefill?: BookingPrefill }).prefill;
  const {config:business,error:configError}=useStaffBusinessConfig();
  const region = useAdminRegion();
  const [selectedCountry, setCountry] = useState<'England' | 'Ireland'>('England');
  const country = region === 'UK' ? 'England' : region ?? selectedCountry;
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [legalConfirmed, setLegalConfirmed] = useState(false);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [postcode, setPostcode] = useState('');
  const collection = useBookingCollections(loadBookingCollections, country, postcode, city);
  const request = useRef<{ tracking: string; timestamp: number } | undefined>(undefined);
  const saving = useRef(false);
  const [rxName, setRxName] = useState('');
  const [rxPhone, setRxPhone] = useState('');
  const [rxAddress, setRxAddress] = useState('');
  const [rxCity, setRxCity] = useState('');
  const [drums, setDrums] = useState('0');
  const [trunks, setTrunks] = useState('0');
  const [drumPrice, setDrumPrice] = useState('');
  const [trunkPrice, setTrunkPrice] = useState('');
  const [sealPrice, setSealPrice] = useState('');
  const [wantSeal, setWantSeal] = useState(false);
  /**
   * Anything that is not a drum, one row each.
   *
   * This used to be a single "Other items (agent quote)" text box, so a booking
   * for a sofa, a fridge and two suitcases arrived as one unpriced sentence —
   * which the invoice could not itemise and the warehouse could not tick off.
   * Drums stay a quantity because they genuinely are interchangeable; a fridge
   * is not, and every one of these needs its own description.
   */
  const [otherItems, setOtherItems] = useState<Array<{ description: string; quantity: string; unitPrice: string }>>([]);

  /**
   * Fill in what we already know about a returning customer.
   *
   * Runs once. Anything the admin then changes is theirs — re-applying on
   * every render would fight the person typing.
   */
  useEffect(() => {
    if (!prefill) return;
    const [first, ...rest] = String(prefill.senderName || '').trim().split(' ');
    if (first) setFirstName(first);
    if (rest.length) setLastName(rest.join(' '));
    if (prefill.senderEmail) setEmail(prefill.senderEmail);
    if (prefill.senderPhone) setPhone(prefill.senderPhone);
    if (prefill.senderAddress) setAddress(prefill.senderAddress);
    if (prefill.senderCity) setCity(prefill.senderCity);
    if (prefill.senderPostcode) setPostcode(prefill.senderPostcode);
    if (/ireland/i.test(String(prefill.senderCountry || ''))) setCountry('Ireland');
    if (prefill.recipientName) setRxName(prefill.recipientName);
    if (prefill.recipientPhone) setRxPhone(prefill.recipientPhone);
    if (prefill.recipientAddress) setRxAddress(prefill.recipientAddress);
    if (prefill.recipientCity) setRxCity(prefill.recipientCity);
    // Last time's items are a starting point, not a repeat order: they are
    // filled in so the admin edits rather than retypes, and priced blank so
    // nobody accidentally re-charges an old price.
    if (prefill.items?.length) {
      setOtherItems(prefill.items
        .filter((item) => String(item.description || '').trim())
        .map((item) => ({
          description: String(item.description || ''),
          quantity: String(item.quantity ?? 1),
          unitPrice: '',
        })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [payment, setPayment] = useState('');
  const [busy, setBusy] = useState(false);

  const currency = country === 'Ireland' ? 'EUR' : 'GBP';
  const symbol = country === 'Ireland' ? '€' : '£';

  useEffect(()=>{if(business)setPayment(current=>current||business.payments.methods[0]?.label||'');},[business]);
  useEffect(() => {
    if (!business) return;
    const localPrice = (id: string) => {
      const row = business.catalogue.find((item) => item.id === id);
      return country === 'Ireland' ? row?.priceIE : row?.priceUK;
    };
    const drum = catalogueUnitPrice(business.catalogue.find(item=>item.id==='plastic_drum'),country,Number(drums)); const trunk = localPrice('trunk'); const seal = localPrice('seal');
    setDrumPrice(drum == null ? '' : String(drum)); setTrunkPrice(trunk == null ? '' : String(trunk)); setSealPrice(seal == null ? '' : String(seal));
  }, [business, country, drums]);

  const totals = useMemo(() => {
    const dQty = parseInt(drums, 10) || 0;
    const tQty = parseInt(trunks, 10) || 0;
    const dUnit = parseFloat(drumPrice) || 0;
    const tUnit = parseFloat(trunkPrice) || 0;
    const sUnit = parseFloat(sealPrice) || 0;
    const sealQty = wantSeal ? dQty + tQty : 0;
    const otherLines = otherItems
      .map((item) => ({
        description: item.description.trim(),
        quantity: Math.max(1, parseInt(item.quantity, 10) || 1),
        unitPrice: parseFloat(item.unitPrice) || 0,
      }))
      .filter((item) => item.description.length > 0);
    const otherTotal = otherLines.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    const base = dQty * dUnit + tQty * tUnit + sealQty * sUnit + otherTotal;
    const premium = payment === 'Pay on Arrival' ? Number(business?.fees.payOnArrivalPremiumPercent || 0) : 0;
    const final = base * (1 + premium / 100);
    return { dQty, tQty, dUnit, tUnit, sUnit, sealQty, base, final, otherLines, otherTotal };
  }, [drums, trunks, drumPrice, trunkPrice, sealPrice, wantSeal, payment, business, otherItems]);

  const submit = async () => {
    if (saving.current || collection.loading || collection.failed) return;
    if (!validPickupPostcode(postcode, country)) {
      Alert.alert('Pickup postcode required', 'Enter the complete postcode or Eircode for the pickup address.');
      return;
    }
    if (!firstName.trim() || !phone.trim() || !address.trim() || !city.trim()) {
      Alert.alert('Missing details', 'Sender name, phone, address and city are required.');
      return;
    }
    if (!rxName.trim() || !rxPhone.trim() || !rxAddress.trim() || !rxCity.trim()) {
      Alert.alert('Missing details', 'Receiver name, phone, address and city are required.');
      return;
    }
    if (otherItems.some((item) => item.description.trim().length < 3)) {
      Alert.alert('Describe every item', 'Each item needs its own description — what it is, its size or material, and its condition. Remove any row you do not need.');
      return;
    }
    if (totals.dQty <= 0 && totals.tQty <= 0 && totals.otherLines.length === 0) {
      Alert.alert('No items', 'Add drums, trunks, or list the items being shipped.');
      return;
    }

    saving.current = true;
    setBusy(true);
    try {
      const { tracking: tn, timestamp: ts } = request.current ??= { tracking: trackingNumber(), timestamp: Date.now() };
      const receiptNumber = `RCP-${tn}`;
      const transactionId = `TX-${tn}`;
      const hasPriced = totals.dQty > 0 || totals.tQty > 0 || totals.otherTotal > 0;
      const paymentMethod = hasPriced ? payment : 'agentQuote';

      const sender = {
        firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim() || null,
        phone: phone.trim(), address: address.trim(), city: city.trim(),
        postcode: postcode.trim().toUpperCase(), country,
      };
      const recipient = {
        name: rxName.trim(), phone: rxPhone.trim(), address: rxAddress.trim(),
        city: rxCity.trim(), country: 'Zimbabwe',
      };
      const selectedCollection = collection.date;
      const metadata = {
        ...(legalConfirmed && { legalAcknowledgement: { version: LEGAL_VERSION, terms: true, privacy: true } }),
        sender, recipient,
        collection: {
          route: collection.route?.name ?? null,
          date: selectedCollection?.date ?? null,
          dateId: selectedCollection?.id ?? null,
          periodId: selectedCollection?.periodId ?? null,
        },
        items: {
          drums: totals.dQty > 0 ? { quantity: totals.dQty, pricePerDrum: totals.dUnit, totalPrice: totals.dQty * totals.dUnit, currency } : null,
          trunks: totals.tQty > 0 ? { quantity: totals.tQty, pricePerTrunk: totals.tUnit, totalPrice: totals.tQty * totals.tUnit, currency } : null,
          // One row per item, plus the joined summary the older readers expect.
          otherItems: totals.otherLines,
          boxes: totals.otherLines.length
            ? { description: totals.otherLines.map((i) => `${i.quantity} × ${i.description}`).join('; ') }
            : null,
          addOns: { metalSeal: wantSeal, metalSealPrice: totals.sUnit },
        },
        pricing: { baseAmount: totals.base, finalAmount: totals.final, paymentMethod, currency },
        shipmentDetails: {
          type: [totals.dQty > 0 && 'Drums', totals.tQty > 0 && 'Trunks', totals.otherLines.length > 0 && 'Other Items'].filter(Boolean).join(' + ') || 'Standard',
          includeDrums: totals.dQty > 0, drumQuantity: totals.dQty,
          includeTrunks: totals.tQty > 0, trunkQuantity: totals.tQty,
          includeOtherItems: totals.otherLines.length > 0, wantMetalSeal: wantSeal,
          category: totals.otherLines.map((i) => i.description).join('; ') || null,
        },
        // A manual booking now carries invoice lines like every other booking,
        // so its invoice and delivery note itemise instead of showing one total.
        // Priced, not invoiced. A manual booking is still a booking: a member
        // of staff raises the invoice from the shipment afterwards, the same as
        // every other route in. Stamping a number here was why a freshly
        // created shipment opened with no Create invoice button.
        invoice: {
          currency,
          items: [
            ...(totals.dQty > 0 ? [{ item: 'Drums', description: 'Plastic shipping drum (200-220L)', quantity: totals.dQty, unitPrice: totals.dUnit }] : []),
            ...(totals.tQty > 0 ? [{ item: 'Trunks', description: 'Trunk / storage box', quantity: totals.tQty, unitPrice: totals.tUnit }] : []),
            ...(totals.sealQty > 0 ? [{ item: 'Metal coded seals', description: 'Metal coded seal', quantity: totals.sealQty, unitPrice: totals.sUnit }] : []),
            ...totals.otherLines.map((line) => ({ item: line.description, description: line.description, quantity: line.quantity, unitPrice: line.unitPrice })),
          ],
          payments: [],
        },
        bookingSource: 'staff-app-manual',
        createdAt: new Date(ts).toISOString(),
      };

      const booking = {
          tracking_number: tn,
          user_id: null,
          // Booking for someone already on file attaches straight to them.
          // The trigger would resolve it from the phone anyway, but this is
          // the case where we know the answer, and an admin correcting a typo
          // in the number should not fork the customer.
          ...(prefill?.customerId ? { customer_id: prefill.customerId } : {}),
          origin: `${city.trim()}, ${country}`,
          destination: `${rxCity.trim()}, Zimbabwe`,
          status: hasPriced ? 'Booking Confirmed' : 'Awaiting Quote',
          collection_schedule_id: selectedCollection ? collection.route?.id : null,
          goods_description: [
            totals.dQty > 0 ? `${totals.dQty} × Plastic shipping drum (200-220L)` : '',
            totals.tQty > 0 ? `${totals.tQty} × Trunk / storage box` : '',
            ...totals.otherLines.map((i) => `${i.quantity} × ${i.description}`),
          ].filter(Boolean).join('\n') || null,
          metadata,
          can_modify: true,
          can_cancel: true,
      };
      const paymentRecord = {
          user_id: null, amount: totals.final, currency,
          payment_method: paymentMethod, payment_status: 'pending', transaction_id: transactionId,
      };

      const receipt = {
        user_id: null,
        receipt_number: receiptNumber, amount: totals.final, currency,
        payment_method: paymentMethod, status: 'pending',
        sender_details: sender, recipient_details: recipient,
        shipment_details: metadata.items,
        payment_info: { paymentMethod, baseAmount: totals.base, finalAmount: totals.final, transactionId },
        collection_info: {
          pickupAddress: `${address.trim()}, ${city.trim()}, ${sender.postcode}`,
          deliveryAddress: `${rxAddress.trim()}, ${rxCity.trim()}, Zimbabwe`,
        },
      };
      const { data, error } = await supabase.rpc('create_staff_booking', {
        p_booking: booking, p_payment: paymentRecord, p_receipt: receipt,
      });
      if (error) throw error;
      if (!data?.shipmentId) throw new Error('The server did not return a booking confirmation.');
      request.current = undefined;

      Alert.alert('Booking created', `Tracking: ${data.trackingNumber}`, [
        { text: 'Done' },
        { text: 'View booking', onPress: async () => {
          const { data: shipment, error: readError } = await supabase.from('shipments')
            .select('*').eq('id', data.shipmentId).single();
          if (readError || !shipment) {
            Alert.alert('Booking saved', `Open Shipments and search for ${data.trackingNumber}.`);
            return;
          }
          navigation.navigate('ShipmentDetail', { shipment });
        } },
      ]);
      // Reset the items but keep the form usable for another booking.
      setLegalConfirmed(false);
      setDrums('0'); setTrunks('0'); setOtherItems([]); setWantSeal(false);
    } catch (e: any) {
      if (collectionSelectionChanged(e?.message ?? '')) collection.reload();
      Alert.alert('Booking failed', e?.message || 'Could not create booking');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  if (!business || configError) return <View style={[styles.safe,{alignItems:'center',justifyContent:'center',padding:spacing.lg}]}><Text style={styles.group}>{configError || 'Loading current catalogue…'}</Text></View>;

  return (
    <ScrollView style={styles.safe} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.group}>Collection country</Text>
      <View style={styles.rowWrap}>
        {(region ? [country] : ['England', 'Ireland'] as const).map((c) => (
          <Pressable key={c} onPress={() => setCountry(c)} style={[styles.chip, country === c && styles.chipActive]}>
            <Text style={[styles.chipText, country === c && styles.chipTextActive]}>{c === 'England' ? 'United Kingdom' : 'Ireland'}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.group}>Sender</Text>
      {navigation.getState().routeNames.includes('Customers') && (
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Customers')} style={styles.chip}>
          <Text style={styles.chipText}>Find existing customer</Text>
        </Pressable>
      )}
      <View style={styles.rowWrap}>
        <Field style={{ flex: 1 }} label="First name" value={firstName} onChange={setFirstName} />
        <Field style={{ flex: 1 }} label="Last name" value={lastName} onChange={setLastName} />
      </View>
      <Field label="Email (optional)" value={email} onChange={setEmail} keyboard="email-address" />
      <Field label="Phone" value={phone} onChange={setPhone} keyboard="phone-pad" />
      <Field label="Pickup address" value={address} onChange={setAddress} />
      <View style={styles.rowWrap}>
        <Field style={{ flex: 1 }} label="City / town" value={city} onChange={setCity} />
        <Field style={{ flex: 1 }} label="Postcode / Eircode (required)" value={postcode} onChange={setPostcode} />
      </View>

      <CollectionChoice selection={collection} palette={colors} />

      <Text style={styles.group}>Receiver (Zimbabwe)</Text>
      <Field label="Full name" value={rxName} onChange={setRxName} />
      <Field label="Phone" value={rxPhone} onChange={setRxPhone} keyboard="phone-pad" />
      <Field label="Delivery address" value={rxAddress} onChange={setRxAddress} />
      <Field label="City / town" value={rxCity} onChange={setRxCity} />

      <Text style={styles.group}>Items</Text>
      <View style={styles.rowWrap}>
        <Field style={{ flex: 1 }} label="Drums" value={drums} onChange={setDrums} keyboard="number-pad" />
        <Field style={{ flex: 1 }} label={`Price/drum (${symbol})`} value={drumPrice} onChange={setDrumPrice} keyboard="decimal-pad" />
      </View>
      <View style={styles.rowWrap}>
        <Field style={{ flex: 1 }} label="Trunks / boxes" value={trunks} onChange={setTrunks} keyboard="number-pad" />
        <Field style={{ flex: 1 }} label={`Price/trunk (${symbol})`} value={trunkPrice} onChange={setTrunkPrice} keyboard="decimal-pad" />
      </View>
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Metal coded seals ({symbol}{sealPrice} per item)</Text>
        <Switch value={wantSeal} onValueChange={setWantSeal} trackColor={{ true: colors.primary }} />
      </View>
      <Text style={styles.fieldLabel}>OTHER ITEMS</Text>
      <Text style={styles.itemsHint}>
        Anything that is not a drum goes on its own line — a sofa, a fridge, a suitcase. Describe each
        one; leave the price at 0 if the office is still quoting it.
      </Text>
      {otherItems.map((item, index) => (
        <View key={index} style={styles.itemCard}>
          <Field
            label={`Item ${index + 1} description`}
            value={item.description}
            onChange={(v) => setOtherItems((rows) => rows.map((row, i) => (i === index ? { ...row, description: v } : row)))}
          />
          <View style={styles.rowWrap}>
            <Field
              style={{ flex: 1 }} label="Qty" keyboard="number-pad" value={item.quantity}
              onChange={(v) => setOtherItems((rows) => rows.map((row, i) => (i === index ? { ...row, quantity: v } : row)))}
            />
            <Field
              style={{ flex: 1 }} label={`Unit price (${symbol})`} keyboard="decimal-pad" value={item.unitPrice}
              onChange={(v) => setOtherItems((rows) => rows.map((row, i) => (i === index ? { ...row, unitPrice: v } : row)))}
            />
          </View>
          <Pressable onPress={() => setOtherItems((rows) => rows.filter((_, i) => i !== index))} hitSlop={8}>
            <Text style={styles.removeItem}>Remove item {index + 1}</Text>
          </Pressable>
        </View>
      ))}
      <Pressable
        style={styles.addItem}
        onPress={() => setOtherItems((rows) => [...rows, { description: '', quantity: '1', unitPrice: '' }])}
      >
        <Text style={styles.addItemText}>+ ADD AN ITEM</Text>
      </Pressable>

      <Text style={styles.group}>Payment</Text>
      <View style={styles.rowWrap}>
        {(business?.payments.methods || []).filter((m) => m.id !== 'other_payment').map((m) => (
          <Pressable key={m.id} onPress={() => setPayment(m.label)} style={[styles.chip, payment === m.label && styles.chipActive]}>
            <Text style={[styles.chipText, payment === m.label && styles.chipTextActive]}>{m.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.totalCard}>
        <Row k="Subtotal" v={`${symbol}${totals.base.toFixed(2)}`} />
        {payment === 'Pay on Arrival' && Number(business.fees.payOnArrivalPremiumPercent || 0)>0 && <Row k={`Pay on Arrival premium (${business.fees.payOnArrivalPremiumPercent}%)`} v={`${symbol}${(totals.final - totals.base).toFixed(2)}`} />}
        <Row k="Total" v={`${symbol}${totals.final.toFixed(2)}`} bold />
      </View>

      <Text accessibilityRole="link" style={{ color: colors.primary }} onPress={() => void Linking.openURL(`${PUBLIC_WEBSITE}/terms-and-conditions`)}>Terms and Conditions</Text>
      <Text accessibilityRole="link" style={{ color: colors.primary }} onPress={() => void Linking.openURL(`${PUBLIC_WEBSITE}/privacy-policy`)}>Privacy Notice</Text>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: legalConfirmed }} onPress={() => setLegalConfirmed(value => !value)}>
        <Text style={{ color: colors.text }}>{legalConfirmed ? '✓ ' : '☐ '}Customer accepted the Terms and acknowledged the Privacy Notice for this booking</Text>
      </Pressable>
      <Pressable style={[styles.submit, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy || collection.loading || collection.failed}>
        {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.submitText}>Create Booking</Text>}
      </Pressable>
    </ScrollView>
  );
}

function Field({ label, value, onChange, keyboard, style }: {
  label: string; value: string; onChange: (v: string) => void;
  keyboard?: 'default' | 'email-address' | 'phone-pad' | 'number-pad' | 'decimal-pad'; style?: object;
}) {
  return (
    <View style={[{ marginBottom: spacing.sm }, style]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input} value={value} onChangeText={onChange}
        keyboardType={keyboard || 'default'} autoCapitalize={keyboard === 'email-address' ? 'none' : 'sentences'}
        placeholderTextColor={colors.textFaint}
      />
    </View>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <View style={styles.totalRow}>
      <Text style={[styles.totalK, bold && styles.totalBold]}>{k}</Text>
      <Text style={[styles.totalV, bold && styles.totalBold]}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  itemsHint: { fontSize: 11.5, color: colors.textMuted, lineHeight: 16, marginBottom: spacing.sm },
  itemCard: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm, backgroundColor: colors.surface },
  removeItem: { fontSize: 12, fontWeight: '700', color: colors.danger },
  addItem: { borderWidth: 1.5, borderColor: colors.primary, borderRadius: radius.sm, paddingVertical: 12, alignItems: 'center', marginBottom: spacing.sm },
  addItemText: { fontSize: 12.5, fontWeight: '800', color: colors.primary },
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: 48 },
  group: {
    fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase',
    letterSpacing: 0.5, marginTop: spacing.lg, marginBottom: spacing.sm,
  },
  rowWrap: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  chipTextActive: { color: colors.white },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted, marginBottom: 4 },
  input: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.md,
    paddingVertical: 9, fontSize: 14, color: colors.text, backgroundColor: colors.surface,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
  switchLabel: { fontSize: 13, color: colors.text, fontWeight: '600' },
  totalCard: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, padding: spacing.md, marginTop: spacing.lg, gap: 6,
  },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  totalK: { fontSize: 13, color: colors.textMuted },
  totalV: { fontSize: 13, color: colors.text, fontWeight: '600' },
  totalBold: { fontSize: 15, fontWeight: '700', color: colors.text },
  submit: { marginTop: spacing.lg, backgroundColor: colors.primary, borderRadius: radius.sm, paddingVertical: 14, alignItems: 'center' },
  submitText: { color: colors.white, fontWeight: '700', fontSize: 15 },
});
