import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { colors, radius, spacing } from '../theme';

export function BookingQuantity({ label, value, onChange, minimum = 0 }: { label: string; value: number; onChange: (quantity: number) => void; minimum?: number }) {
  const { palette } = useAppTheme();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, marginBottom: spacing.sm, backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: radius.md }}>
    <Text style={{ flex: 1, color: palette.text, fontWeight: '600' }}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`Remove one ${label}`} disabled={value <= minimum} onPress={() => onChange(Math.max(minimum, value - 1))} style={{ padding: 10, opacity: value <= minimum ? 0.35 : 1 }}><Text style={{ fontSize: 23, color: colors.green }}>−</Text></Pressable>
    <TextInput accessibilityLabel={`${label} quantity`} keyboardType="number-pad" value={String(value || 0)} onChangeText={text => { if (/^\d{0,3}$/.test(text)) onChange(Number(text)); }} onBlur={() => { if (value < minimum) onChange(minimum); }} selectTextOnFocus style={{ width: 48, height: 42, textAlign: 'center', borderWidth: 1, borderColor: palette.border, borderRadius: radius.sm, color: palette.text, fontSize: 16 }} />
    <Pressable accessibilityRole="button" accessibilityLabel={`Add one ${label}`} disabled={value >= 500} onPress={() => onChange(Math.min(500, value + 1))} style={{ padding: 10 }}><Text style={{ fontSize: 23, color: colors.green }}>+</Text></Pressable>
  </View>;
}
