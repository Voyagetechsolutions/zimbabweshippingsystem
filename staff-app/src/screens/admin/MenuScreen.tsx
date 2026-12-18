import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { View, Text, SectionList, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useViewRole } from '../../context/ViewRoleContext';
import { useAuth } from '../../context/AuthContext';
import { useAdminRegion } from '../../context/AdminRegionContext';
import { colors, radius, spacing } from '../../theme';
import type { MenuStackParams } from '../../navigation/types';

type Props = NativeStackScreenProps<MenuStackParams, 'MenuHome'>;

type Item = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  // Either a screen in this stack, a tab jump, or a placeholder.
  to?: keyof MenuStackParams;
  params?: Record<string, unknown>;
  tab?: string;
  placeholder?: boolean;
  // Finance-only entries are hidden from logistics/operations staff.
  finance?: boolean;
  adminOnly?: boolean;
  superOnly?: boolean;
};

// Enterprise-style categories: Operations / Sales / Finance / Administration.
const SECTIONS: { title: string; data: Item[] }[] = [
  {
    title: 'Operations',
    data: [
      { label: 'Manual Booking', icon: 'add-circle-outline', to: 'ManualBooking' },
      { label: 'All Shipments', icon: 'cube-outline', to: 'AllShipments' },
      { label: 'Collection Periods', icon: 'calendar-outline', to: 'Periods' },
      // The office delivery notes, filed under the period that collected them,
      // exactly like the shipments and the invoices.
      { label: 'Delivery Notes', icon: 'document-text-outline', to: 'Periods', params: { mode: 'notes' } },
      { label: 'Pickup Zones', icon: 'location-outline', to: 'PickupZones' },
      { label: 'Map Locations', icon: 'map-outline', to: 'MapLocations' },
    ],
  },
  {
    title: 'Sales',
    data: [
      { label: 'Loyalty Program', icon: 'gift-outline', to: 'LoyaltyAdmin' },
      { label: 'Customers', icon: 'people-outline', to: 'Customers' },
      { label: 'Quote Requests', icon: 'pricetag-outline', to: 'CustomQuotes' },
    ],
  },
  {
    title: 'Finance',
    data: [
      { label: 'Finance Overview', icon: 'wallet-outline', to: 'FinanceOverview', finance: true },
      { label: 'Invoices', icon: 'receipt-outline', to: 'Periods', params: { mode: 'invoices' }, finance: true },
      { label: 'Payments', icon: 'card-outline', to: 'Periods', params: { mode: 'payments' }, finance: true },
      { label: 'Collection Reconciliation', icon: 'receipt-outline', to: 'CollectionReconciliation', finance:true },
      { label: 'Reports', icon: 'stats-chart-outline', to: 'Reports' },
      // Revenue by route and by consignment, and what each customer is worth.
      // Both read the same database functions the website reads.
      { label: 'Revenue Reports', icon: 'bar-chart-outline', to: 'RevenueReport' },
      { label: 'Customer Accounts', icon: 'wallet-outline', to: 'CustomerAccounts' },
      { label: 'Analytics', icon: 'analytics-outline', to: 'Analytics' },
    ],
  },
  {
    title: 'Administration',
    data: [
      { label: 'Company Activity & Access', icon: 'shield-checkmark-outline', to: 'CompanyActivity', superOnly: true },
      { label: 'Settings', icon: 'settings-outline', to: 'Account' },
    ],
  },
];

export default function MenuScreen({ navigation }: Props) {
  const region = useAdminRegion();
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  useFocusEffect(useCallback(() => { let live = true; void supabase.rpc('is_super_admin').then(({data,error}) => { if(live) setIsSuperAdmin(!error && data === true); }); return () => {live = false;}; }, []));
  const { clearRole } = useViewRole();
  const { canAccessFinance, canSwitchDashboards } = useAuth();
  // Logistics staff share this dashboard but must not see finance or staff
  // administration; the same rules are enforced again by RLS and the RPCs.
  const sections = SECTIONS
    .map((section) => ({
      ...section,
      data: section.data.filter((item) => {
        if (region) return (
          item.to === 'ManualBooking' || item.to === 'AllShipments' || item.to === 'Periods'
          || item.to === 'Customers' || item.to === 'CustomQuotes' || item.to === 'Account'
        );
        if (item.superOnly && !isSuperAdmin) return false;
        if (item.finance && !canAccessFinance) return false;
        if (item.adminOnly && !canSwitchDashboards) return false;
        return true;
      }),
    }))
    .filter((section) => section.data.length > 0);

  const open = (item: Item) => {
    if (item.tab) {
      // Jump to a bottom tab (Home / Shipments).
      (navigation as any).navigate(item.tab);
    } else if (item.placeholder) {
      navigation.navigate('Placeholder', { title: item.label });
    } else if (item.to) {
      navigation.navigate(item.to as any, item.params as any);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.label}
        contentContainerStyle={styles.content}
        ListHeaderComponent={<Text style={styles.title}>More</Text>}
        renderSectionHeader={({ section }) => (
          <Text style={styles.group}>{section.title}</Text>
        )}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => open(item)}>
            <Ionicons name={item.icon} size={18} color={colors.primary} style={styles.rowIcon} />
            <Text style={styles.rowLabel}>{item.label}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
          </Pressable>
        )}
        stickySectionHeadersEnabled={false}
        ListFooterComponent={canSwitchDashboards ? (
          <Pressable style={styles.switchRow} onPress={clearRole}>
            <Ionicons name="swap-horizontal-outline" size={19} color={colors.primary} />
            <Text style={styles.switchLabel}>Switch Dashboard</Text>
            <Ionicons name="chevron-forward" size={17} color={colors.primary} />
          </Pressable>
        ) : null}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xl },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginBottom: spacing.sm },
  group: {
    fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase',
    letterSpacing: 0.5, marginTop: spacing.lg, marginBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm,
    paddingHorizontal: spacing.md, paddingVertical: 12, marginBottom: 6,
  },
  rowIcon: { marginRight: spacing.md },
  rowLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  switchRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.primary, borderRadius: radius.sm, backgroundColor: colors.surface },
  switchLabel: { flex: 1, fontSize: 14, fontWeight: '800', color: colors.primary },
});
