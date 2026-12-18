import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { PUBLIC_WEBSITE } from './serviceAccess';
import type { MaintenanceStatus } from './serviceAccess';

export function useMaintenanceForeground(refresh: () => Promise<void>) {
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => listener.remove();
  }, [refresh]);
}

export function MaintenanceScreen({ status, refresh, signIn, signOut }: {
  status: MaintenanceStatus; refresh: () => void;
  signIn?: (email: string, password: string) => Promise<{ error?: string }>; signOut?: () => Promise<void>;
}) {
  const movement = useRef(new Animated.Value(0)).current;
  const [reduced, setReduced] = useState(true);
  const [showLogin, setShowLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => undefined);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (reduced) { movement.setValue(0); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(movement, { toValue: -9, duration: 450, useNativeDriver: true }),
      Animated.timing(movement, { toValue: 0, duration: 450, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [reduced, movement]);
  async function enter() {
    if (!signIn) return;
    setBusy(true);
    setError('');
    try {
      const result = await signIn(email.trim(), password);
      if (result.error) setError(result.error);
      setPassword('');
    } catch { setError('Sign-in could not be completed. Try again.'); }
    finally { setBusy(false); }
  }
  return <View style={styles.screen}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.crew}>
      <Text style={styles.art}>👷</Text>
      <Animated.Text style={[styles.art, { transform: [{ translateY: movement }, { rotate: movement.interpolate({ inputRange: [-9, 0], outputRange: ['-16deg', '9deg'] }) }] }]}>🛠️</Animated.Text>
      <Text style={styles.art}>👷</Text>
    </View>
    <Text accessibilityRole="header" style={styles.title}>Maintenance in progress</Text>
    <Text style={styles.body}>{status.message || 'Our crew is working on the service. Please check back shortly.'}</Text>
    {!!status.resumeAt && <Text style={styles.body}>Expected back {new Date(status.resumeAt).toLocaleString()}</Text>}
    <Pressable accessibilityRole="button" onPress={refresh}><Text style={styles.link}>Check again</Text></Pressable>
    {signOut ? <Pressable accessibilityRole="button" onPress={() => void signOut()}><Text style={styles.link}>Sign out</Text></Pressable> : signIn &&
      <Pressable accessibilityRole="button" onPress={() => setShowLogin(value => !value)}><Text style={styles.link}>Owner sign-in</Text></Pressable>}
    {showLogin && !signOut && <View style={styles.form}>
      <TextInput style={styles.input} accessibilityLabel="Email" placeholder="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      <TextInput style={styles.input} accessibilityLabel="Password" placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry />
      {!!error && <Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
      <Pressable accessibilityRole="button" disabled={busy || !email || !password} onPress={() => void enter()}><Text style={styles.link}>{busy ? 'Signing in…' : 'Sign in'}</Text></Pressable>
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`${PUBLIC_WEBSITE}/auth`)}><Text style={styles.link}>Other sign-in options on the website</Text></Pressable>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#102b25', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  crew: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  art: { fontSize: 44 }, title: { color: '#fff', fontSize: 30, fontWeight: '800', textAlign: 'center' },
  body: { color: '#d9eae4', fontSize: 16, textAlign: 'center' }, link: { color: '#d7e982', textDecorationLine: 'underline', padding: 6 },
  form: { width: '100%', maxWidth: 350, gap: 8 }, input: { backgroundColor: '#fff', color: '#102b25', borderRadius: 8, padding: 10 },
});
