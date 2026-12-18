import { BookingQuantity } from '../components/BookingQuantity';
import { bookingQuantityProblem, drumQuantities, setDrumQuantity } from '../../../src/utils/drumPurchases';
import { editableBooking } from '../../../src/utils/editableBooking';
import { bookableCatalogueItem } from '../../../src/utils/bookingRules';
import { scheduleMatchesPostcode } from '../lib/postcode';
import React, { useEffect, useState, useRef } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardAwareScroll } from '../components/KeyboardAwareScroll';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { Button, Field, FlagStripe, SectionTitle } from '../components/ui';
import { colors, radius, spacing } from '../theme';
import { useAppTheme } from '../context/ThemeContext';
import { longDate, ordinalDate, isoDay } from '../lib/format';
import { useBusinessConfig } from '../lib/businessConfig';
import { receiverOnlyEdit, receiverEditClosed } from '../lib/bookingEditPolicy';

const PLACEHOLDER_TEXT = /^(to be (confirmed|assigned)|not (set|assigned)|tbc|n\/?a|none|unknown|-|—)$/i;
const cleanCollectionValue = (value: unknown): string | undefined => {
  const text = String(value ?? '').trim();
  if (!text || PLACEHOLDER_TEXT.test(text)) return undefined;
  return text;
};

export default function EditShipmentScreen() {
  const navigation = useNavigation<any>();
  const initializedId=useRef<string|null>(null);
  const { id } = useRoute<any>().params || {};
  const { palette } = useAppTheme();
  // Keep "Save changes" clear of Android's system navigation bar.
  const insets = useSafeAreaInsets();
  const { config: business, loading: configLoading, error: configError, reload: reloadConfig } = useBusinessConfig();
  const [section, setSection] = useState('collection');
  const [originalDetails, setOriginalDetails] = useState<any>({items:{}});
  const [loadError,setLoadError]=useState<string|null>(null);
  const [loaded,setLoaded]=useState(false);
  const showError=(title:string,message:string)=>Platform.OS==='web'?window.alert(`${title}\n${message}`):Alert.alert(title,message);
  const payments = [...business.payments.methods.filter((m) => m.id !== 'other_payment' && m.id !== 'pay_on_arrival').map((m) => m.label), ...business.payments.otherProviders.map((m) => m.label)];
  const [busy, setBusy] = useState(true);
  const [sender, setSender] = useState<any>({});
  const [recipient, setRecipient] = useState<any>({});
  const [collection, setCollection] = useState<any>({});
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [schedules, setSchedules] = useState<any[]>([]);
  const [receiverOnly, setReceiverOnly] = useState(false);
  const [details,setDetails]=useState<any>({items:{},sealsRequested:0,purchaseDrums:null,goodsDescription:''});
  const [invoiceIssued,setInvoiceIssued]=useState(false);

  useEffect(() => { if(configLoading || configError || initializedId.current===id)return; let active=true; (async () => { try {
    const [{ data: shipment, error }, { data: dates }] = await Promise.all([
      supabase.from('shipments').select('id,origin,destination,status,collection_status,driver_status,metadata').eq('id', id).single(),
      // Every collection still open, not one per route: a route runs once a
      // consignment and two or three are normally open, so moving from
      // September to October is a real choice a customer may want to make.
      supabase.from('route_collection_dates')
        .select('id,pickup_on,collection_schedule:collection_schedules!inner(id,route,country,areas)')
        .eq('published', true)
        .is('deleted_at', null)
        .gte('pickup_on', isoDay(new Date()))
        .order('pickup_on', { ascending: true })
        .limit(400),
    ]);
    if(!active)return;
    if (error || !shipment) { showError('Could not open booking', error?.message || 'Shipment not found.'); navigation.goBack(); return; }
    const meta: any = shipment.metadata || {};
    if (receiverEditClosed(shipment)) { Alert.alert('Contact the team', 'Delivery has started or this booking is closed. Please contact us to make a correction.'); navigation.goBack(); return; }
    setReceiverOnly(receiverOnlyEdit(shipment)); if(receiverOnlyEdit(shipment))setSection('receiver');
    setSender({...meta.sender || meta.senderDetails || {},postalCode:meta.sender?.postalCode||meta.sender?.postcode||meta.senderDetails?.postalCode||''}); setRecipient(meta.recipient || meta.recipientDetails || {}); setCollection(meta.collection || {});
    initializedId.current=id;
    const editable=editableBooking(meta,business.catalogue);setDetails(editable);setOriginalDetails(editable);setInvoiceIssued(Boolean(meta.invoice?.invoiceNumber));
    setPaymentMethod(meta.pricing?.paymentMethod || 'Bank Transfer');
    const ireland = String(meta.sender?.country || '').toLowerCase().includes('ireland');
    setSchedules((dates || [])
      .map((row: any) => {
        const [y, m, d] = String(row.pickup_on).split('-').map(Number);
        const parsed = new Date(y, m - 1, d);
        return {
          // The date row identifies the option; the schedule id is what the
          // booking stores as its route, and two options can share one.
          optionId: row.id,
          scheduleId: row.collection_schedule?.id,
          route: row.collection_schedule?.route,
          country: row.collection_schedule?.country,
          areas: row.collection_schedule?.areas,
          // Written to metadata.collection.date, which the server parses back
          // to decide the consignment — so it must be the ordinal spelling.
          pickup_date: ordinalDate(parsed),
          parsed,
        };
      })
      .filter((row: any) => row.scheduleId && (ireland
        ? String(row.country || '').toLowerCase().includes('ireland')
        : !String(row.country || '').toLowerCase().includes('ireland')))
      .sort((a: any, b: any) => a.parsed.getTime() - b.parsed.getTime()));
    } catch(e:any){if(active)setLoadError(e.message||'Could not load your booking.');} finally{if(active){setBusy(false);setLoaded(true);}}
  })(); return()=>{active=false;}; }, [id,business.catalogue,configLoading,configError]);

  const save = async () => {
    if(busy)return;
    const quantityProblem=bookingQuantityProblem(details);if(!receiverOnly&&quantityProblem){showError('Check quantities',quantityProblem);return;}
    if ((!receiverOnly && !sender.phone?.trim()) || !recipient.name?.trim() || !recipient.phone?.trim()) { showError('Complete the details', 'Receiver name and phone are required, along with sender phone when editing collection details.'); return; }
    setBusy(true);
    const origin = `${sender.country || 'United Kingdom'}: ${sender.address || ''}, ${sender.city || ''} ${sender.postalCode || ''}`;
    const destination = `${recipient.address || ''}, ${recipient.city || ''}`;
    const routeVal = cleanCollectionValue(collection.route);
    const dateVal = cleanCollectionValue(collection.date);
    const scheduleVal = cleanCollectionValue(collection.scheduleId);
    try {
    const { data, error } = receiverOnly
      ? await supabase.rpc('update_customer_receiver', { p_shipment_id: id, p: { name: recipient.name, phone: recipient.phone } })
      : await supabase.rpc('update_customer_shipment', {
        p_shipment_id: id,
        p: {
          ...details,
          sender,
          recipient,
          ...(routeVal ? { route: routeVal } : {}),
          ...(dateVal ? { collectionDate: dateVal } : {}),
          ...(scheduleVal ? { scheduleId: scheduleVal } : {}),
          paymentMethod,
          origin,
          destination,
        },
      });
    if(error)throw error;
    if(!data?.id)throw new Error('The booking was not updated. Please try again.');
    if(Platform.OS==='web'){window.alert('Booking updated. Your saved details will appear when you return.');navigation.goBack();}
    else Alert.alert('Booking updated', 'Your changes have been saved.', [{ text: 'Done', onPress: () => navigation.goBack() }]);
    }catch(e:any){showError('Could not save changes',e.message||'Please try again.');}finally{setBusy(false);}
  };

  if(!loaded&&!loadError&&!configError)return <SafeAreaView style={[styles.safe,{backgroundColor:palette.bg}]}><ActivityIndicator color={colors.green}/><Text style={{color:palette.text,textAlign:'center'}}>Loading your booking…</Text></SafeAreaView>;
  return <SafeAreaView style={[styles.safe,{backgroundColor:palette.bg}]} edges={['top']}><FlagStripe />
    <View style={styles.header}><Pressable onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={22} color={palette.text} /></Pressable><Text style={[styles.title,{color:palette.text}]}>Edit booking</Text><View style={{width:22}} /></View>
    <KeyboardAwareScroll contentContainerStyle={[styles.body, { paddingBottom: 48 + insets.bottom }]}>
      {configError||loadError?<><Text style={{color:palette.text}}>{configError||loadError}</Text>{configError&&<Button title="Retry" onPress={reloadConfig}/>}</>:null}
      {(busy&& !sender.phone)||configLoading?<ActivityIndicator color={colors.green}/>:null}
      {!receiverOnly&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:16}}>{[['collection','Collection'],['receiver','Receiver'],['items','Items'],['payment','Payment']].map(([key,label])=><Pressable accessibilityRole="button" accessibilityState={{selected:section===key}} key={key} onPress={()=>setSection(key)} style={{padding:10,borderRadius:radius.sm,backgroundColor:section===key?colors.green:palette.surface,borderWidth:1,borderColor:palette.border}}><Text style={{color:section===key?'white':palette.text}}>{label}</Text></Pressable>)}</View>}
      {receiverOnly ? <Text style={[styles.note,{color:palette.textMuted}]}>You can correct the receiver's name and phone until delivery starts. Contact the team for changes to addresses, dates or prices.</Text> : section==='collection'?<>
      <SectionTitle text="Collection contact" />
      <Field label="First name" value={sender.firstName || sender.name || ''} onChangeText={(firstName)=>setSender({...sender,firstName,name:undefined})}/>
      <Field label="Last name" value={sender.lastName || ''} onChangeText={(lastName)=>setSender({...sender,lastName})}/>
      <Field label="Email" value={sender.email || ''} onChangeText={(email)=>setSender({...sender,email})} keyboardType="email-address"/>
      <Field label="Collection address" value={sender.address || ''} onChangeText={(address) => setSender({...sender,address})} />
      <Field label="Town / city" value={sender.city || ''} onChangeText={(city) => setSender({...sender,city})} />
      <Field label="Postcode / Eircode" value={sender.postalCode || ''} onChangeText={(postalCode) => setSender({...sender,postalCode})} />
      <Field label="Sender phone" value={sender.phone || ''} onChangeText={(phone) => setSender({...sender,phone})} keyboardType="phone-pad" />
      </>:null}
      {(section==='receiver'||receiverOnly)&&<>
      <SectionTitle text="Receiver" />
      <Field label="Full name" value={recipient.name || ''} onChangeText={(name) => setRecipient({...recipient,name})} />
      <Field label="Phone" value={recipient.phone || ''} onChangeText={(phone) => setRecipient({...recipient,phone})} keyboardType="phone-pad" />
      {!receiverOnly ? <>
      <Field label="Delivery address" value={recipient.address || ''} onChangeText={(address) => setRecipient({...recipient,address})} multiline />
      <Field label="Town / city" value={recipient.city || ''} onChangeText={(city) => setRecipient({...recipient,city})} />
      </>:null}</>}
      {!receiverOnly&&section==='collection'&&<>
      <SectionTitle text="Upcoming collection date" />
      {collection.date&&<Text style={[styles.note,{color:palette.textMuted}]}>Current collection: {collection.route} — {collection.date}. Choose another date below to change it.</Text>}
      {schedules.filter(date=>scheduleMatchesPostcode(date.areas,sender.postalCode,sender.city,sender.country,date.route)).map((date) => {
        // The route alone no longer identifies a choice, so the stored date has
        // to agree too — otherwise picking October would light up September as
        // well, both being the same route.
        const selected = collection.scheduleId === date.scheduleId && collection.date === date.pickup_date;
        return (
          <Pressable
            key={date.optionId}
            onPress={() => setCollection({ route: date.route, date: date.pickup_date, scheduleId: date.scheduleId })}
            style={[styles.option, { backgroundColor: palette.surface, borderColor: selected ? colors.green : palette.border }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: palette.text }]}>{date.route}</Text>
              <Text style={{ color: palette.textMuted }}>{longDate(date.parsed)}</Text>
            </View>
            <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={21} color={selected ? colors.green : palette.textFaint} />
          </Pressable>
        );
      })}
      </>}
      {!receiverOnly&&section==='items'&&<>
      <SectionTitle text="Shipment items" />
      <Text style={[styles.note,{color:palette.textMuted}]}>Use + to add items. Drum purchases and drum shipping are separate. Metal and plastic quantities are saved independently.</Text>
      {invoiceIssued&&<Text style={[styles.note,{color:palette.textMuted}]}>You can add items before collection. Existing invoiced quantities cannot be reduced here; contact the team for corrections.</Text>}
      <SectionTitle text="Buy drums from us" />
      {(['metal','plastic'] as const).map(type=><BookingQuantity key={type} label={`${type==='metal'?'Metal drum':'Plastic drum'} to buy`} value={drumQuantities(details.purchaseDrums)[type]} minimum={invoiceIssued?drumQuantities(originalDetails.purchaseDrums)[type]:0} onChange={quantity=>setDetails((current:any)=>({...current,purchaseDrums:setDrumQuantity(current.purchaseDrums,type,quantity)}))}/>)}
      <SectionTitle text="Items to ship" />
      {business.catalogue.filter(c=>!bookableCatalogueItem(c,sender.country||'United Kingdom')&&c.id!=='seal'&&Number(details.items?.[c.id])>0).map(item=><Text key={item.id} style={[styles.note,{color:palette.textMuted}]}>{details.items[item.id]} × {item.label} retained from your original booking. Contact the team to change this item.</Text>)}
      {business.catalogue.filter(c=>bookableCatalogueItem(c,sender.country||'United Kingdom')).map(item=><BookingQuantity key={item.id} label={item.label} value={Number(details.items?.[item.id]||0)} minimum={invoiceIssued?Number(originalDetails.items?.[item.id]||0):0} onChange={quantity=>setDetails((current:any)=>({...current,items:{...current.items,[item.id]:quantity}}))}/>)}
      <BookingQuantity label="Metal coded seals" value={Number(details.sealsRequested||0)} minimum={invoiceIssued?Number(originalDetails.sealsRequested||0):0} onChange={sealsRequested=>setDetails((current:any)=>({...current,sealsRequested}))}/>
      <Field label="Goods description" value={details.goodsDescription||''} multiline onChangeText={goodsDescription=>setDetails({...details,goodsDescription})}/>
      </>}
      {!receiverOnly&&section==='payment'&&<>
      <SectionTitle text="Payment method" />
      {payments.map((method) => <Pressable key={method} onPress={() => setPaymentMethod(method)} style={[styles.option,{backgroundColor:palette.surface,borderColor:paymentMethod===method?colors.green:palette.border}]}><Text style={[styles.optionTitle,{color:palette.text,flex:1}]}>{method}</Text><Ionicons name={paymentMethod===method?'radio-button-on':'radio-button-off'} size={21} color={paymentMethod===method?colors.green:palette.textFaint}/></Pressable>)}
      </>}
      <Text style={[styles.note,{color:palette.textMuted}]}>Save changes applies every section. Item additions are priced automatically before collection starts.</Text>
      <Button title="SAVE CHANGES" onPress={save} busy={busy||configLoading} disabled={Boolean(configError||loadError)} />
    </KeyboardAwareScroll>
  </SafeAreaView>;
}

const styles=StyleSheet.create({safe:{flex:1},header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:spacing.lg},title:{fontSize:17,fontWeight:'800'},body:{padding:spacing.lg,paddingTop:0,paddingBottom:48},option:{flexDirection:'row',alignItems:'center',borderWidth:1.5,borderRadius:radius.md,padding:spacing.md,marginBottom:spacing.sm},optionTitle:{fontSize:14,fontWeight:'700'},note:{fontSize:12,lineHeight:17,marginVertical:spacing.md}});
