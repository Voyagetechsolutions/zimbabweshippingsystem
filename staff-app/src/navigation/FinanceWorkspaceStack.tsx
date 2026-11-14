import CollectionReconciliationScreen from '../screens/admin/CollectionReconciliationScreen';
import PaymentProofsScreen from '../screens/admin/PaymentProofsScreen';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { FinanceRegisterScreen, FinanceWorkspaceScreen } from '../screens/FinanceWorkspaceScreen';
import FinanceBooksScreen from '../screens/FinanceBooksScreen';
import ReportsScreen from '../screens/admin/ReportsScreen';
import CustomersScreen from '../screens/admin/CustomersScreen';
import CustomerDetailScreen from '../screens/admin/CustomerDetailScreen';
import CustomQuotesScreen from '../screens/admin/CustomQuotesScreen';
import { ExpenseDetailsScreen } from '../screens/FinanceExperienceScreens';
import { ZimmyFinanceScreen } from '../screens/FinanceInsightsScreens';
import PaymentsScreen from '../screens/admin/PaymentsScreen';
import InvoicesScreen from '../screens/admin/InvoicesScreen';
import { PaymentDetailsScreen, ReconciliationScreen } from '../screens/FinanceExperienceScreens';

import DocumentScreen from '../screens/admin/DocumentScreen';
import ManualBookingScreen from '../screens/admin/ManualBookingScreen';
import ShipmentDetailScreen from '../screens/ShipmentDetailScreen';
import ShipmentPeriodsScreen from '../screens/admin/ShipmentPeriodsScreen';
import PeriodInvoicesScreen from '../screens/admin/PeriodInvoicesScreen';
import PeriodPaymentsScreen from '../screens/admin/PeriodPaymentsScreen';
import PeriodShipmentsScreen from '../screens/admin/PeriodShipmentsScreen';
const Stack=createNativeStackNavigator();
export default function FinanceWorkspaceStack(){return <Stack.Navigator initialRouteName="Workspace" screenOptions={{headerShown:false}}>
  <Stack.Screen name="CollectionReconciliation" component={CollectionReconciliationScreen} options={{headerShown:true,title:"Collection reconciliation"}}/>
  <Stack.Screen name="Workspace" component={FinanceWorkspaceScreen}/>
  <Stack.Screen name="Register" component={FinanceRegisterScreen}/>
  <Stack.Screen name="Expenses" component={FinanceBooksScreen}/>
  <Stack.Screen name="ExpenseDetails" component={ExpenseDetailsScreen}/>
  <Stack.Screen name="Zimmy" component={ZimmyFinanceScreen}/>
  <Stack.Screen name="Reports" component={ReportsScreen as any}/>
  <Stack.Screen name="Customers" component={CustomersScreen as any}/>
  <Stack.Screen name="CustomerDetail" component={CustomerDetailScreen as any} options={{headerShown:true,title:'Customer'}}/>
  <Stack.Screen name="ManualBooking" component={ManualBookingScreen as any}/>
  <Stack.Screen name="ShipmentDetail" component={ShipmentDetailScreen as any} options={{headerShown:true,title:'Shipment'}}/>
  <Stack.Screen name="QuoteRequests" component={CustomQuotesScreen as any}/>
  <Stack.Screen name="Payments" component={PaymentsScreen}/>
  <Stack.Screen name="PaymentDetails" component={PaymentDetailsScreen}/>
  <Stack.Screen name="Reconciliation" component={ReconciliationScreen}/>
  <Stack.Screen name="Invoices" component={InvoicesScreen}/>
  <Stack.Screen name="Periods" component={ShipmentPeriodsScreen}/>
  <Stack.Screen name="PeriodInvoices" component={PeriodInvoicesScreen}/><Stack.Screen name="PeriodPayments" component={PeriodPaymentsScreen} options={{headerShown:false}}/>
  <Stack.Screen name="PeriodShipments" component={PeriodShipmentsScreen}/>
  <Stack.Screen name="Document" component={DocumentScreen} options={{headerShown:false}}/>
  <Stack.Screen name="PaymentProofs" component={PaymentProofsScreen}/>
</Stack.Navigator>}
