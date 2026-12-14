import DriverSequenceScreen from '../screens/DriverSequenceScreen';
import PendingCollectionsScreen from '../screens/PendingCollectionsScreen';
import CompletedCollectionsScreen from '../screens/CompletedCollectionsScreen';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import DriverDashboardScreen from '../screens/DriverDashboardScreen';
import CollectionScannerScreen from '../screens/CollectionScannerScreen';
import { DriverReportIssueScreen, DriverStopDetailsScreen } from '../screens/DriverExperienceScreens';
import type { DriverStackParams } from './types';
import { colors } from '../theme';

const Stack = createNativeStackNavigator<DriverStackParams>();

export default function DriverStack() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
      }}
    >
      <Stack.Screen name="RoutePlan" component={DriverSequenceScreen} options={{headerShown:false}} />
      <Stack.Screen name="TodayRun" component={DriverDashboardScreen} options={{ headerShown: false }} />
      <Stack.Screen name="StopDetails" component={DriverStopDetailsScreen as any} options={{ headerShown: false }} />
      <Stack.Screen name="ReportIssue" component={DriverReportIssueScreen as any} options={{ headerShown: false }} />
      <Stack.Screen name="PendingCollections" component={PendingCollectionsScreen} options={{title:"Pending collection sync"}} />
      <Stack.Screen name="CompletedCollections" component={CompletedCollectionsScreen} options={{ title: 'Completed collections' }} />
      <Stack.Screen name="StopWorkflow" component={CollectionScannerScreen} options={{ title: 'Proof of Collection' }} />
    </Stack.Navigator>
  );
}
