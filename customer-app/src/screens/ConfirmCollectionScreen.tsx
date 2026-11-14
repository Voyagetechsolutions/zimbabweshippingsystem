import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { loadSlot, windowLabel } from '../lib/collectionSlots';
import { useAppTheme } from '../context/ThemeContext';
export default function ConfirmCollectionScreen() {
  const navigation=useNavigation<any>(),{id}=useRoute<any>().params||{}, {palette}=useAppTheme();
  const [slot,setSlot]=useState<any>(null),[collection,setCollection]=useState<any>({}),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  useEffect(()=>{let active=true;(async()=>{try{const [s,r]=await Promise.all([loadSlot(id),supabase.from('shipments').select('metadata').eq('id',id).single()]);if(r.error)throw r.error;if(active){setSlot(s);setCollection(r.data?.metadata?.collection||{});}}catch(e:any){if(active)setError(e.message);}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[id]);
  return <SafeAreaView style={{flex:1,backgroundColor:palette.bg,padding:24}}><Pressable onPress={()=>navigation.goBack()}><Text style={{color:palette.green}}>‹ Back</Text></Pressable><Text style={{fontSize:24,fontWeight:'800',color:palette.text,marginVertical:24}}>Collection details</Text>{loading?<ActivityIndicator/>:error?<Text style={{color:palette.text}}>{error}</Text>:<View style={{gap:16}}><Text style={{color:palette.text,fontWeight:'700'}}>{collection.route||'Route being arranged'}</Text><Text style={{color:palette.text}}>{collection.date||'Collection date to be confirmed'}</Text><Text style={{color:palette.text}}>{slot?.dispatch_start&&slot.dispatch_end?`Planned collection window: ${windowLabel(slot.dispatch_start,slot.dispatch_end)}`:'The team will share your collection window after planning the route.'}</Text><Text style={{color:palette.textMuted}}>The collection team plans arrival times for the route. Please be available on your selected collection date; contact us if you need to change the date.</Text></View>}</SafeAreaView>;
}
