import React from 'react';
import DraggableFlatList from 'react-native-draggable-flatlist';
import type {RouteStopListProps} from './RouteStopList';
export default function RouteStopList({data,renderRow,onReorder,header,footer,enabled}:RouteStopListProps){
 return <DraggableFlatList data={data} keyExtractor={item=>item.stopId} activationDistance={12} autoscrollThreshold={70} autoscrollSpeed={150}
  contentContainerStyle={{padding:14,gap:10,paddingBottom:35}} ListHeaderComponent={<>{header}</>} ListFooterComponent={<>{footer}</>}
  onDragEnd={({data:rows})=>onReorder(rows)} renderItem={({item,getIndex,drag,isActive})=>renderRow(item,getIndex()||0,enabled?drag:()=>{},isActive)} />;
}
