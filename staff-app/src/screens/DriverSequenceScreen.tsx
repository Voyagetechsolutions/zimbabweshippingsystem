import React,{useCallback,useEffect,useState} from 'react';
import {ActivityIndicator,Linking,Platform,Pressable,Switch,Text,View} from 'react-native';
import {useFocusEffect,useNavigation,useRoute} from '@react-navigation/native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import {useAuth} from '../context/AuthContext';
import {supabase} from '../lib/supabase';
import {Alert} from '../lib/alerts';
import {colors} from '../theme';
import {loadOrderedRun,saveRouteOrder,routeOrderProposal,applyRouteOrder,acceptDispatchOrder,optimiseAssignedRoute,type OrderedRun} from '../lib/driverRouteOrder';
import {readCollectionJSON,writeCollectionJSON} from '../lib/collectionStorage';
import {optimiseRoute,isUsablePoint} from '../lib/routeOptimiser';
import {getDriverLocation,type Point} from '../lib/driverLocation';
import {navigationOptions,multiStopGoogleMapsUrl} from '../lib/navigationLinks';
import type {RunStop} from '../lib/routePlan';
import RunMap from '../components/RunMap';
import RouteStopList from '../components/RouteStopList';
import {prepareCollectionManifest} from '../lib/collectionManifest';
const openStop=(s:RunStop)=>!['completed','failed'].includes(s.status);
const day=()=>{const now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);};
export default function DriverSequenceScreen(){
 const user=useAuth().session?.user.id;const nav=useNavigation<any>();const params=useRoute().params as {date?:string}|undefined;const [date,setDate]=useState(params?.date||day());
 const[run,setRun]=useState<OrderedRun|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[parked,setParked]=useState(false),[message,setMessage]=useState(''),[conflict,setConflict]=useState(false),[point,setPoint]=useState<Point|null>(null),[selected,setSelected]=useState<RunStop|null>(null);
 const load=useCallback(async()=>{if(!user)return;try{
  const key=`driver-route-date:${user}:${date}`;let id=await readCollectionJSON<string>(user,key);
  const query=await supabase.from('driver_runs').select('id').eq('driver_id',user).eq('run_date',date).eq('run_type','pickup').neq('status','cancelled').maybeSingle();
  if(!query.error){id=query.data?.id||null;if(id)await writeCollectionJSON(user,key,id);}
  if(!id){setRun(null);setMessage(query.error?'Open the assigned run online once before working offline.':'Dispatch has not assigned a collection run for this date.');return;}
  const current=await loadOrderedRun(user,id);setRun(current);
  const pending=await routeOrderProposal(user,id);setConflict(pending?.state==='conflict'||pending?.state==='failed');
  setMessage(pending?pending.state==='pending'?'Order saved on this phone — pending sync.':pending.lastError||'Dispatch changed this route. Review the latest order.':'Order synchronized with dispatch.');
  try{await prepareCollectionManifest(user,current.stops.map(stop=>({id:stop.stopId,shipmentId:stop.shipmentId,status:stop.status})));}catch(error:any){setMessage(error.message||'Collection details are not fully downloaded. Refresh before going offline.');}
 }catch(e:any){setMessage(e.message||'Could not load this run.');}finally{setLoading(false);}},[user,date]);
 useFocusEffect(useCallback(()=>{void load();void getDriverLocation().then(p=>setPoint(p.point));},[load]));
 useEffect(()=>{if(parked)return;const timer=setInterval(()=>void load(),30000);return()=>clearInterval(timer);},[load,parked]);
 const chooseDate=async()=>{if(!user)return;const r=await supabase.from('driver_runs').select('run_date,route_name,status').eq('driver_id',user).eq('run_type','pickup').neq('status','cancelled').order('run_date',{ascending:false}).limit(50);if(r.error){setMessage(r.error.message);return;}if(!r.data?.length){setMessage('No collection runs are assigned to this account. Dispatch must assign your driver account.');return;}Alert.alert('Choose an assigned run','Closed runs are read-only.',[...r.data.map(row=>({text:`${row.run_date} · ${row.route_name||'Collection'} · ${row.status}`,onPress:()=>{setLoading(true);setParked(false);setDate(row.run_date);}})),{text:'Cancel',style:'cancel' as const}]);};
 const remaining=run?.stops.filter(openStop)||[];const done=run?.stops.filter(s=>!openStop(s))||[];
 const editable=Boolean(parked&&!busy&&!conflict&&run&&['planned','active'].includes(run.status));
 const reorder=async(rows:RunStop[])=>{if(!run||!user||!editable)return;setBusy(true);
  const ids=rows.map(s=>s.stopId);const before=run;setRun(applyRouteOrder(run,ids));setMessage('Saving order…');
  try{const saved=await saveRouteOrder(user,run,ids);if(saved.run)setRun(saved.run);setConflict(['conflict','failed'].includes(saved.state));setMessage(saved.state==='synced'?'Order synchronized with dispatch.':saved.state==='pending'?'Order saved on this phone — pending sync.':'Dispatch changed the route. Your proposed order is kept for review.');}
  catch(e:any){setRun(before);setMessage(e.message||'Order could not be saved.');}finally{setBusy(false);}
 };
 const navigate=(stop:RunStop)=>{
  const start=()=>{const options=navigationOptions(stop,Platform.OS);if(!options.length){Alert.alert('Collection address missing','Call the customer or ask dispatch to verify the pickup address.');return;}
   Alert.alert('Navigate to collection',stop.address||stop.customerName||'',options.map(o=>({text:o.label,onPress:()=>{void Linking.openURL(o.url).catch(()=>Alert.alert('Maps unavailable','Open Google Maps in your browser and check this pickup address.'));}})).concat([{text:'Cancel',onPress:()=>{}}]));};
  if(!stop.addressVerified||stop.geocodePrecision==='approximate')Alert.alert('Check pickup location',stop.address||'This location has not been verified. Confirm it with the customer.',[{text:'Cancel',style:'cancel'},{text:'I checked the address',onPress:start}]);else start();
 };
 const optimise=()=>Alert.alert('Replace your chosen order?','Suggest an order using your current position and straight-line distances. Road conditions and driving times are checked in Google Maps.',[{text:'Cancel',style:'cancel'},{text:'Suggest order',onPress:()=>{const result=optimiseRoute(point,remaining,s=>isUsablePoint({latitude:s.latitude!,longitude:s.longitude!})?{latitude:s.latitude!,longitude:s.longitude!}:null);void reorder([...result.ordered,...result.unplaceable]);}}]);
 const optimiseOnline=()=>Alert.alert('Optimize your assigned route?','This replaces your chosen order using the existing planner with priorities, time windows and service durations. Travel estimates are approximate; Maps handles road navigation.',[{text:'Cancel',style:'cancel'},{text:'Optimize route',onPress:()=>{if(!run||!user||!editable)return;setBusy(true);void optimiseAssignedRoute(user,run).then(next=>{setRun(next);setMessage('Route optimized and synchronized. Driving times remain approximate.');}).catch(e=>setMessage(e.message||'Could not optimize. Your saved order is retained.')).finally(()=>setBusy(false));}}]);
 const button=(label:string,action:()=>void,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={{padding:13,borderWidth:1,borderColor:colors.primary,borderRadius:9,opacity:disabled?.45:1}}><Text style={{color:colors.primary,fontWeight:'800'}}>{label}</Text></Pressable>;
 const pins=(run?.stops||[]).flatMap(s=>isUsablePoint({latitude:s.latitude!,longitude:s.longitude!})?[{id:s.stopId,latitude:s.latitude!,longitude:s.longitude!,title:s.customerName||'Collection',description:s.address||'',kind:'collection' as const,order:s.stopOrder,done:!openStop(s)}]:[]);
 const header=<View style={{gap:12,marginBottom:14}}><View style={{flexDirection:'row',alignItems:'center',gap:12}}>{button('Back',()=>nav.goBack())}<Text style={{fontWeight:'900',fontSize:22,flex:1}}>Collection order</Text></View><Text>{run?.routeName||'Assigned route'} · {date}</Text>{button('Choose assigned run',()=>void chooseDate(),busy)}<Text>{remaining.length} remaining · {done.length} finished</Text><Text accessibilityRole="alert">{message}</Text>{loading?<ActivityIndicator/>:null}
  <View style={{flexDirection:'row',alignItems:'center',gap:12}}><Switch value={parked} onValueChange={value=>{if(!value){setParked(false);return;}void getDriverLocation().then(location=>{setPoint(location.point);if((location.point?.speedMetersPerSecond||0)>2){setMessage('Stop the vehicle before changing the route.');return;}setParked(true);});}}/><Text style={{flex:1}}>I am parked. Enable changing the stop order.</Text></View>
  <Text>Hold the handle and drag a collection. “Make next” moves it to the first unfinished position. Finished stops stay locked.</Text>
  <View style={{flexDirection:'row',gap:8}}>{button('Refresh',()=>void load(),busy)}{button('Optimise route',optimiseOnline,!editable||remaining.length<2)}{button('Offline suggestion',optimise,!editable||remaining.length<2)}{button('Navigate next',()=>remaining[0]&&navigate(remaining[0]),!remaining.length)}</View>
  {conflict&&button('Review latest dispatch order',()=>Alert.alert('Use the latest dispatch order?','Your device proposal will be archived. Review newly added or completed stops, then arrange the remaining collections again.',[{text:'Cancel',style:'cancel'},{text:'Use dispatch order',onPress:()=>{if(user&&run)void acceptDispatchOrder(user,run.runId).then(fresh=>{setRun(fresh);setConflict(false);setMessage('Latest dispatch order loaded. Your previous proposal is archived.');});}}]))}
  {pins.length>0?<RunMap height={250} stops={[...(point?[{id:'driver',...point,title:'You are here',description:'Current driver location',kind:'driver' as const,order:'D'}]:[]),...pins]} focusStopId={remaining[0]?.stopId} polylines={[{id:'planned',color:colors.primary,coordinates:pins.filter(p=>!p.done)}]} onStopPress={pin=>setSelected(run?.stops.find(s=>s.stopId===pin.id)||null)}/>:null}
  {pins.length>1?<Text>Map lines show the collection sequence, not road directions or travel time.</Text>:null}
  {selected?<View style={{gap:8}}><Text style={{fontWeight:'800'}}>{selected.customerName} · {selected.address}</Text>{button('Navigate to selected collection',()=>navigate(selected))}{openStop(selected)&&button('Make selected collection next',()=>void reorder([selected,...remaining.filter(s=>s.stopId!==selected.stopId)]),!editable)}</View>:null}
 </View>;
 const footer=<View style={{gap:10,marginTop:15}}>{done.map(s=><View key={s.stopId} style={{padding:12,opacity:.6}}><Text>🔒 {s.stopOrder}. {s.customerName} · {s.status}</Text></View>)}{remaining.length>1&&button('Open ordered route in Google Maps',()=>{if(remaining.some(s=>!s.addressVerified)){Alert.alert('Check collection addresses','Confirm each unverified pickup using its Navigate button before navigating the whole route.');return;}const link=multiStopGoogleMapsUrl(point,remaining);if(link)Alert.alert('Open route',`This opens the first ${link.covered} of ${remaining.length} stops in your chosen order. Return here for any remaining collections.`,[{text:'Cancel',style:'cancel'},{text:'Open Maps',onPress:()=>void Linking.openURL(link.url)}]);})}</View>;
 return <SafeAreaView style={{flex:1,backgroundColor:colors.bg}}><RouteStopList enabled={editable} data={remaining} header={header} footer={footer} onReorder={rows=>void reorder(rows)} renderRow={(stop,index,drag,active)=><View style={{padding:12,gap:9,borderWidth:1,borderColor:active?colors.primary:colors.border,borderRadius:12,backgroundColor:'white',opacity:active?.8:1}}><View style={{flexDirection:'row',alignItems:'center',gap:10}}><Pressable accessibilityLabel={`Hold and drag ${stop.customerName}`} delayLongPress={350} onLongPress={drag} disabled={!editable} style={{padding:13}}><Ionicons name="reorder-three" size={27} color={colors.primary}/></Pressable><View style={{flex:1}}><Text style={{fontWeight:'800'}}>{stop.stopOrder}. {stop.customerName}</Text><Text>{stop.customerReference||stop.trackingNumber}</Text><Text>{stop.address||'Pickup address missing'}</Text></View></View><View style={{flexDirection:'row',gap:7,flexWrap:'wrap'}}>{button('Make next',()=>void reorder([stop,...remaining.filter(s=>s.stopId!==stop.stopId)]),!editable||index===0)}{button('Navigate',()=>navigate(stop))}{button('Open collection',()=>nav.navigate('StopWorkflow',{stop:{id:stop.stopId,shipmentId:stop.shipmentId,kind:'collection',customerName:stop.customerName||'',trackingNumber:stop.trackingNumber||''}}))}</View></View>}/></SafeAreaView>;
}
