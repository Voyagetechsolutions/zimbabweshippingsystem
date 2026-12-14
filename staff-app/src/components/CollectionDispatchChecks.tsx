import React,{useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {supabase} from '../lib/supabase';
export default function CollectionDispatchChecks(){
 const[rows,setRows]=useState<any[]|null>(null),[error,setError]=useState('');
 const load=async()=>{const r=await supabase.rpc('collection_dispatch_exceptions');if(r.error)setError(r.error.message);else{setRows(r.data||[]);setError('');}};
 return <View style={{gap:8,padding:12,borderWidth:1,borderColor:'#ddd'}}><Text style={{fontWeight:'800'}}>Booking and dispatch exceptions</Text><Pressable onPress={()=>void load()} style={{padding:12}}><Text>Check country, period and missing stops</Text></Pressable>{error?<Text accessibilityRole="alert">{error}</Text>:null}{rows?.map(r=><Text key={r.shipmentId}>{r.reference} · {r.region} · {r.route||'Unassigned'} · {r.date} · {r.period} — {r.issue}</Text>)}{rows?.length===0?<Text>No assignment exceptions found.</Text>:null}</View>;
}
