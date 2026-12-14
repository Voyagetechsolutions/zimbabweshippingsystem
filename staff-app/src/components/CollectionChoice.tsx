import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { useBookingCollections } from '../../../src/utils/bookingCollections';

type Palette = { text: string; textMuted: string; border: string; surface: string };

function Dropdown({ label, value, options, onSelect, palette }: {
  label: string; value: string; options: Array<{ id: string; label: string }>;
  onSelect: (id: string) => void; palette: Palette;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.id === value);
  return (
    <View style={{ gap: 5 }}>
      <Text style={{ color: palette.text, fontWeight: '600' }}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + (selected?.label ?? 'Choose')}
        accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
        style={{ minHeight: 46, padding: 10, borderWidth: 1, borderColor: palette.border,
          borderRadius: 8, backgroundColor: palette.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: palette.text, flex: 1 }}>{selected?.label ?? 'Choose'}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={palette.textMuted} />
      </Pressable>
      {open && options.map((option) => (
        <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: option.id === value }}
          onPress={() => { onSelect(option.id); setOpen(false); }}
          style={{ minHeight: 44, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name={option.id === value ? 'radio-button-on' : 'radio-button-off'} size={16} color={palette.text} />
          <Text style={{ color: palette.text }}>{option.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function CollectionChoice({ selection, palette }: {
  selection: ReturnType<typeof useBookingCollections>; palette: Palette;
}) {
  if (!selection.ready) return null;
  if (selection.loading) return <Text accessibilityLiveRegion="polite" style={{ color: palette.textMuted }}>Checking collection routes and dates…</Text>;
  if (selection.failed) return (
    <Pressable accessibilityRole="button" onPress={selection.reload} style={{ minHeight: 44 }}>
      <Text style={{ color: palette.text }}>Could not load collection dates. Try again.</Text>
    </Pressable>
  );
  const { route, date, routes } = selection;
  return (
    <View style={{ gap: 10, marginBottom: 10 }}>
      {route && <Dropdown key={route.id} label="Collection route" value={route.id} palette={palette}
        options={routes.map((option) => ({ id: option.id, label: option.name }))} onSelect={selection.selectRoute} />}
      {route && date && <Dropdown key={route.id + '-dates'} label="Collection date" value={date.id} palette={palette}
        options={route.dates} onSelect={selection.selectDate} />}
      {!date && <Text style={{ color: palette.textMuted }}>{route
        ? 'There are no published collection dates for this route.'
        : 'There is no collection route for this address yet.'} You can book now and our team will confirm collection.</Text>}
    </View>
  );
}
