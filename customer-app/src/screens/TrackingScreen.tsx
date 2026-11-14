import React,{useEffect,useState} from 'react';
import {View,Text,Pressable,ActivityIndicator} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useNavigation,useRoute} from '@react-navigation/native';
import {supabase} from '../lib/supabase';
import {useAppTheme} from '../context/ThemeContext';
export default function TrackingScreen(){
 const nav=useNavigation<any>();const{params}=useRoute<any>();const{palette}=useAppTheme();const[data,setData]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true);
 useEffect(()=>{let live=true;void(async()=>{try{const r=await supabase.rpc('get_shipment_tracking_info',{tracking_num:params.trackingNumber});if(r.error)throw r.error;if(!live)return;if(r.data)setData(r.data);else setError('No shipment matches that tracking number. Check it and try again.');}catch(e:any){if(live)setError('Tracking could not load. Please check your connection and try again.');}finally{if(live)setBusy(false);}})();return()=>{live=false;};},[params.trackingNumber]);
 return <SafeAreaView style={{flex:1,backgroundColor:palette.bg}}><View style={{padding:20,gap:16}}><Pressable accessibilityRole="button" onPress={()=>nav.goBack()}><Text style={{color:palette.green}}>Back to shipments</Text></Pressable><Text style={{fontSize:24,fontWeight:'700',color:palette.text}}>Track your goods</Text>{busy?<ActivityIndicator/>:null}{error?<Text accessibilityRole="alert">{error}</Text>:null}{data?<><Text selectable style={{fontWeight:'700',color:palette.text}}>{data.tracking_number}</Text><Text style={{fontSize:20,color:palette.green}}>{data.status}</Text><Text style={{color:palette.text}}>From: {data.origin}</Text><Text style={{color:palette.text}}>To: {data.destination}</Text><Text style={{color:palette.textMuted}}>Updated: {data.last_updated?new Date(data.last_updated).toLocaleString():'Awaiting update'}</Text><Text style={{color:palette.textMuted}}>Sign in to the booking account to view invoices, payments and private shipment details.</Text></>:null}</View></SafeAreaView>;
}
