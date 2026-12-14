import React,{useRef} from 'react';
import {ScrollView} from 'react-native';
import type {RunStop} from '../lib/routePlan';
export type RouteStopListProps={data:RunStop[];renderRow:(row:RunStop,index:number,drag:()=>void,active:boolean)=>React.ReactElement;onReorder:(rows:RunStop[])=>void;header:React.ReactNode;footer:React.ReactNode;enabled:boolean};
export default function RouteStopList({data,renderRow,onReorder,header,footer,enabled}:RouteStopListProps){
 const from=useRef<number|null>(null);
 return <ScrollView contentContainerStyle={{padding:14,gap:10,paddingBottom:35}}>{header}{data.map((row,i)=><div key={row.stopId} draggable={enabled} onDragStart={()=>{if(enabled)from.current=i;}} onDragEnd={()=>{from.current=null;}} onDragOver={e=>{if(enabled)e.preventDefault();}} onDrop={e=>{e.preventDefault();if(!enabled||from.current==null)return;const next=[...data];const[moved]=next.splice(from.current,1);next.splice(i,0,moved);from.current=null;onReorder(next);}}>{renderRow(row,i,()=>{},false)}</div>)}{footer}</ScrollView>;
}
