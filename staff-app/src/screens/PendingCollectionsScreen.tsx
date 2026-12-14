import React,{useCallback,useState} from 'react';
import { ScrollView,Text,Pressable,View,ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { readPendingCollectionRecords,submitCollection } from '../lib/collectionSubmission';
import { Alert } from '../lib/alerts';
import { colors } from '../theme';
import {supabase} from '../lib/supabase';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {DriverStackParams} from '../navigation/types';
import {loadUnfinishedCollections,type UnfinishedCollection} from '../lib/unfinishedCollections';
export default function PendingCollectionsScreen(){
 const navigation=useNavigation<NativeStackNavigationProp<DriverStackParams>>();
 const[unfinished,setUnfinished]=useState<UnfinishedCollection[]>([]),[loadError,setLoadError]=useState('');
 const user=useAuth().session?.user.id;const[rows,setRows]=useState<any[]>([]),[busy,setBusy]=useState<string|null>(null);
 const load=useCallback(async()=>{if(!user)return;setLoadError('');const results=await Promise.allSettled([readPendingCollectionRecords(user),loadUnfinishedCollections(user)]);if(results[0].status==='fulfilled')setRows(results[0].value);if(results[1].status==='fulfilled')setUnfinished(results[1].value);if(results.some(r=>r.status==='rejected'))setLoadError('Some recovery records could not be loaded. Keep the app data intact and refresh when connected.');},[user]);useFocusEffect(useCallback(()=>{setRows([]);setUnfinished([]);void load();},[load]));
 const retry=async(row:any)=>{if(!user||busy)return;setBusy(row.stopId);try{const result=await submitCollection(user,row.stopId,{},true);Alert.alert(result.completionReceiptId?'Collection confirmed':'Prices saved','Server receipt: '+(result.completionReceiptId||result.receiptId));await load();}catch(error:any){Alert.alert('Not confirmed',error.message);await load();}finally{setBusy(null);}};
 const review=async(row:any)=>{if(!user||busy||!row.request)return;setBusy(row.stopId);try{const {error}=await supabase.rpc('report_collection_sync',{p_stop_id:row.stopId,p_submission_id:'legacy-review-'+row.request.id,p_state:'failed',p_error_code:'LEGACY_RECOVERY',p_error_message:'Recovered legacy device submission needs authorized office review; no amounts have been applied.',p_request:row.request.invoice});if(error)throw error;Alert.alert('Sent for office review','The original device values remain here and are now visible as unconfirmed evidence in Collection reconciliation. No invoice amount or payment was changed.');}catch(error:any){Alert.alert('Review not sent',error.message);}finally{setBusy(null);}};
 return <ScrollView contentContainerStyle={{padding:20,gap:16}}>
 <Text style={{fontSize:22,fontWeight:'800'}}>Unfinished collections and pending sync</Text>
 <Pressable disabled={busy!==null} onPress={()=>void load()}><Text style={{color:colors.primary}}>Refresh recovery records</Text></Pressable>
 {loadError?<Text accessibilityRole="alert">{loadError}</Text>:null}
 <Text style={{fontSize:18,fontWeight:'700'}}>Arrived; handover unfinished</Text>
 <Text>Your assigned collections from the last 90 days. Arrival alone does not confirm collection. Reopen the handover to check prices and payments and finish it.</Text>
 {unfinished.map(row=><View key={row.stop.id} style={{padding:16,gap:8,backgroundColor:'white',borderWidth:1,borderColor:colors.border,borderRadius:10}}>
  <Text style={{fontWeight:'700'}}>{row.stop.trackingNumber} · {row.stop.customerName}</Text>
  <Text>{row.runDate} · {row.routeName||'Collection'} · Unfinished</Text>
  <Pressable accessibilityRole="button" disabled={busy!==null} onPress={()=>navigation.navigate('StopWorkflow',{stop:row.stop})} style={{padding:14,backgroundColor:colors.primary,borderRadius:8}}><Text style={{color:'white',fontWeight:'700'}}>Resume collection handover</Text></Pressable>
 </View>)}
 {!unfinished.length&&!loadError?<Text>No unfinished arrivals found.</Text>:null}
 <Text style={{fontSize:18,fontWeight:'700'}}>Submissions on this device</Text><Text>These requests belong to this device. Pending or failed requests are not completed collections. Keep this app and its data intact.</Text>{!rows.length?<Text>No pending collection submissions on this device.</Text>:null}{rows.map(row=><View key={row.stopId} style={{padding:16,gap:8,backgroundColor:'white',borderWidth:1,borderColor:colors.border,borderRadius:10}}><Text selectable>Stop: {row.stopId}</Text><Text>{row.error?'Recovery needed':row.request?.invoice?.validationVersion!==2?'Legacy recovered request — office review required':row.request?.state==='failed'?'Sync failed — action required':row.request?.completion?'Collected — pending sync':'Prices and payments — pending sync'}</Text>{row.error?<Text>{row.error}</Text>:<><Text selectable>Request: {row.request?.id}</Text>{row.request?.invoice?.items?.map((item:any,index:number)=><Text key={index}>{item.description} × {item.quantity}: {row.request.invoice.currency} {item.unitPrice} each</Text>)}<Text>Cash received: {row.request?.invoice?.currency} {row.request?.invoice?.amountPaid||0}</Text>{row.request?.invoice?.validationVersion!==2?<Pressable disabled={busy!==null} onPress={()=>void review(row)}><Text>Send recovered values for office review</Text></Pressable>:null}<Text>{row.request?.lastError||'Waiting for a server receipt.'}</Text><Pressable disabled={busy!==null||row.request?.invoice?.validationVersion!==2} onPress={()=>void retry(row)} style={{padding:14,backgroundColor:colors.primary,borderRadius:8}}>{busy===row.stopId?<View><ActivityIndicator color="white"/><Text style={{color:'white'}}>Synchronising…</Text></View>:<Text style={{color:'white',fontWeight:'700'}}>Retry original submission</Text>}</Pressable></>}</View>)}</ScrollView>;
}
