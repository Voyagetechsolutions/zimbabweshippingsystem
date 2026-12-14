import React, { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Card, SectionTitle } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { colors, spacing } from '../../theme';

export const customerActivityTypes = [
  'new_booking', 'quote_request', 'customer_enquiry', 'support_enquiry',
  'regional_booking', 'regional_quote', 'regional_enquiry', 'regional_support',
];

type Notice = {
  id: string;
  type: string;
  title: string;
  message: string;
  related_id: string;
  is_read: boolean;
  created_at: string;
};

export default function CustomerActivityScreen() {
  const { session } = useAuth();
  const navigation = useNavigation<any>();
  const userId = session?.user.id;
  const [rows, setRows] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [details, setDetails] = useState<{ title: string; message: string; phone?: string } | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    const result = await supabase.from('notifications').select('id,type,title,message,related_id,is_read,created_at')
      .eq('user_id', userId).in('type', customerActivityTypes).order('created_at', { ascending: false }).limit(100);
    setLoading(false);
    if (result.error) setError('Could not load customer activity. Pull down to retry.');
    else { setError(''); setRows(result.data || []); }
  }, [userId]);

  useFocusEffect(useCallback(() => {
    if (!userId) return;
    void load();
    const channel = supabase.channel(`staff-customer-activity-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, load)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, userId]));

  const open = async (notice: Notice) => {
    setError('');
    try {
      if (notice.type === 'new_booking' || notice.type === 'regional_booking') {
        const { data, error: failure } = await supabase.from('shipments').select('*').eq('id', notice.related_id).is('deleted_at', null).single();
        if (failure) throw failure;
        navigation.navigate('ShipmentDetail', { shipment: data });
      } else if (notice.type === 'quote_request' || notice.type === 'regional_quote') {
        navigation.navigate('CustomQuotes', { quoteId: notice.related_id });
      } else if (notice.type === 'customer_enquiry' || notice.type === 'regional_enquiry') {
        const { data, error: failure } = await supabase.from('customer_requests')
          .select('customer_name,request_type,message,whatsapp_number').eq('id', notice.related_id).single();
        if (failure) throw failure;
        setDetails({ title: [data.request_type, data.customer_name].filter(Boolean).join(' · '), message: data.message || notice.message, phone: data.whatsapp_number });
      } else {
        const { data, error: failure } = await supabase.from('support_tickets').select('subject,message').eq('id', notice.related_id).single();
        if (failure) throw failure;
        setDetails({ title: data.subject, message: data.message });
      }
      if (!notice.is_read) {
        const { error: failure } = await supabase.from('notifications').update({ is_read: true }).eq('id', notice.id);
        if (!failure) setRows(current => current.map(row => row.id === notice.id ? { ...row, is_read: true } : row));
      }
    } catch {
      setError('Could not open this record. It may have been removed or your access may have changed.');
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
      {details ? <Card>
        <SectionTitle>{details.title}</SectionTitle>
        <Text selectable style={{ color: colors.text, lineHeight: 22, marginBottom: spacing.sm }}>{details.message}</Text>
        {!!details.phone?.replace(/\D/g, '') && <Pressable onPress={() => {
          void Linking.openURL(`https://wa.me/${details.phone?.replace(/\D/g, '')}`).catch(() => Alert.alert('Could not open WhatsApp'));
        }}><Text style={{ color: colors.primary }}>Reply on WhatsApp</Text></Pressable>}
        <Pressable onPress={() => setDetails(null)} style={{ marginTop: spacing.sm }}><Text style={{ color: colors.primary }}>Back to activity</Text></Pressable>
      </Card> : rows.map(notice => (
        <Pressable key={notice.id} accessibilityRole="button" onPress={() => void open(notice)}>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
              <Text style={{ color: colors.text, fontWeight: '800', flex: 1 }}>{notice.title}</Text>
              {!notice.is_read && <Text style={{ color: colors.primary, fontWeight: '700' }}>Unread</Text>}
            </View>
            <Text numberOfLines={2} style={{ color: colors.text, marginVertical: 4 }}>{notice.message}</Text>
            <Text style={{ color: colors.textMuted }}>{new Date(notice.created_at).toLocaleString()}</Text>
          </Card>
        </Pressable>
      ))}
      {!loading && !rows.length && !error ? <Text style={{ color: colors.textMuted }}>New bookings, quote requests and enquiries will appear here.</Text> : null}
    </ScrollView>
  );
}
