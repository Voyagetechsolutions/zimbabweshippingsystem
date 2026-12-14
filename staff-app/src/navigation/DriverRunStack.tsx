import PendingCollectionsScreen from '../screens/PendingCollectionsScreen';
import CompletedCollectionsScreen from '../screens/CompletedCollectionsScreen';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import CollectionScannerScreen from '../screens/CollectionScannerScreen';
import DriverDepotHandoverScreen from '../screens/DriverDepotHandoverScreen';
import { DriverReportIssueScreen, DriverRouteMapScreen, DriverRunOverviewScreen, DriverRunSummaryScreen, DriverStopDetailsScreen } from '../screens/DriverExperienceScreens';
import CollectionsAheadScreen from '../screens/CollectionsAheadScreen';
import DriverRouteScreen from '../screens/DriverSequenceScreen';
import DriverSearchScreen from '../screens/DriverSearchScreen';
import type { DriverRunStackParams } from './types';
import { colors } from '../theme';

const Stack = createNativeStackNavigator<DriverRunStackParams>();

export default function DriverRunStack() {
  return <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: colors.surface }, headerTintColor: colors.text, headerTitleStyle: { fontWeight: '700' } }}>
    <Stack.Screen name="MyRun" component={DriverRunOverviewScreen} options={{ headerShown: false }} />
    <Stack.Screen name="RouteMap" component={DriverRouteMapScreen} options={{ headerShown: false }} />
    <Stack.Screen name="RunSummary" component={DriverRunSummaryScreen} options={{ headerShown: false }} />
    <Stack.Screen name="DepotHandover" component={DriverDepotHandoverScreen} options={{ headerShown: false }} />
    <Stack.Screen name="StopDetails" component={DriverStopDetailsScreen} options={{ headerShown: false }} />
    <Stack.Screen name="CollectionsAhead" component={CollectionsAheadScreen} options={{ headerShown: false }} />
    <Stack.Screen name="RoutePlan" component={DriverRouteScreen} options={{ headerShown: false }} />
    <Stack.Screen name="FindShipment" component={DriverSearchScreen} options={{ headerShown: false }} />
    <Stack.Screen name="ReportIssue" component={DriverReportIssueScreen} options={{ headerShown: false }} />
    <Stack.Screen name="PendingCollections" component={PendingCollectionsScreen} options={{title:"Pending collection sync"}} />
      <Stack.Screen name="CompletedCollections" component={CompletedCollectionsScreen} options={{ title: 'Completed collections' }} />
    <Stack.Screen name="StopWorkflow" component={CollectionScannerScreen as any} options={{ title: 'Proof of Collection' }} />
  </Stack.Navigator>;
}
