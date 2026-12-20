import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, Pressable, Text, View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useAppTheme } from '../context/ThemeContext';
import { colors } from '../theme';

type Activity = { date: string; kind: 'stamp' | 'redeemed' | 'carried'; reference: string; amount: number; currency: string; reversed: boolean; refundPending: boolean };
type Card = { joined: boolean; qr?: string; seen?: boolean; stamps?: number; ready?: boolean; history?: Activity[] };

type Props = { navigation: { navigate: (name: string) => void } };

export default function LoyaltyScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const [available, setAvailable] = useState(false);
  useFocusEffect(useCallback(() => {
    let current = true;
    setAvailable(false);
    void supabase.rpc('loyalty_program_available').then(({ data, error }) => {
      if (current) setAvailable(!error && data === true);
    }, () => undefined);
    return () => { current = false; };
  }, []));

  if (available) return <ActiveLoyaltyCard navigation={navigation} />;

  return <SafeAreaView edges={['bottom']} style={[styles.comingSoon, { backgroundColor: palette.bg }]}>
    <View style={[styles.gift, { backgroundColor: palette.greenSoft }]} accessible={false}>
      <Ionicons name="gift-outline" size={34} color={palette.green} />
    </View>
    <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>Coming soon</Text>
    <Text style={[styles.teaser, { color: palette.textMuted }]}>The Loyalty Program will be available here when it launches.</Text>
  </SafeAreaView>;
}

function ActiveLoyaltyCard({ navigation }: Props) {
  const { session } = useAuth();
  const { palette } = useAppTheme();
  const [card, setCard] = useState<Card | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (!session?.user.id) { setCard(null); return; }
      const result = await supabase.rpc('loyalty_card', { p_action: 'read' });
      if (!active) return;
      setCard(result.data);
      setError(result.error?.message || '');
    };
    void refresh();
    const unsub = (navigation as any).addListener('focus', refresh);
    return () => { active = false; unsub(); };
  }, [navigation, session?.user.id]);
  async function update(action: 'join' | 'seen' | 'read') {
    setBusy(true);
    const { data, error } = await supabase.rpc('loyalty_card', { p_action: action });
    setError(error?.message || '');
    if (!error) { setCard(data); setShowHelp(false); }
    setBusy(false);
  }
  const button = (label: string, action: () => void) => <Pressable accessibilityRole="button" disabled={busy} onPress={action} style={styles.button}><Text style={styles.buttonText}>{label}</Text></Pressable>;
  return <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: palette.bg }}><ScrollView contentContainerStyle={styles.content}>
    <Text style={[styles.title, { color: palette.text }]}>Your loyalty card</Text>
    {(!card?.joined || !card.seen || showHelp) && <View style={styles.help}>
      <Text style={styles.helpTitle}>Five stamps earn 20% off</Text>
      <Text style={styles.helpText}>Ask your driver to scan this card at collection. Each scanned, completed shipment earns one stamp.</Text>
      <Text style={styles.helpText}>Use the reward on your next eligible scanned shipment when you pay in full in advance or in cash at collection. The discount applies to eligible shipping charges.</Text>
      {card?.joined && button('Got it', () => void update('seen'))}
    </View>}
    {!!error && <><Text accessibilityRole="alert" style={{ color: palette.text }}>{error}</Text>{button('Retry', () => void update('read'))}</>}
    {!session ? button('Sign in or register', () => navigation.navigate('Auth')) : card && !card.joined && button('Join loyalty program', () => void update('join'))}
    {card?.joined && card.qr && <>
      <View style={styles.card}><View style={styles.qr} accessible accessibilityLabel="Loyalty card QR for your driver"><QRCode value={card.qr} size={166} /></View>
        <Text style={styles.helpTitle}>{card.ready ? '20% reward ready' : `${card.stamps} of 5 stamps`}</Text>
        <Text style={styles.helpText}>Show this QR to your driver at collection.</Text>
      </View>
      {card.seen && !showHelp && button('How it works', () => setShowHelp(true))}
      <Text style={[styles.helpTitle, { color: palette.text }]}>Scan history</Text>
      {!card.history?.length && <Text style={{ color: palette.text }}>Your completed scans will appear here.</Text>}
      {card.history?.map((row, index) => <View key={`${row.date}-${index}`} style={styles.history}>
        <Text style={{ color: palette.text }}>{row.reference || 'Shipment'} · {new Date(row.date).toLocaleDateString()}</Text>
        <Text style={{ color: palette.textMuted }}>{row.reversed ? 'Stamp reversed' : row.kind === 'stamp' ? 'Stamp earned' : row.kind === 'carried' ? 'Reward carried forward' : row.refundPending ? 'Reward used · refund pending' : '20% reward used'}</Text>
      </View>)}
    </>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  comingSoon: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  gift: { width: 68, height: 68, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  teaser: { maxWidth: 280, lineHeight: 22, textAlign: 'center' },
  content: { padding: 20, gap: 16 }, title: { fontSize: 26, fontWeight: '800' },
  help: { backgroundColor: '#19382e', borderRadius: 16, padding: 18, gap: 10 }, helpText: { color: '#d8e9df', lineHeight: 21 },
  helpTitle: { color: 'white', fontWeight: '800', fontSize: 17 }, card: { backgroundColor: '#102b25', borderRadius: 22, padding: 22, gap: 14, alignItems: 'center' },
  qr: { backgroundColor: 'white', padding: 13, borderRadius: 10 }, button: { backgroundColor: colors.green, borderRadius: 10, padding: 13, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: '800' }, history: { paddingVertical: 8, gap: 4 },
});
