import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import RootNavigator from './src/navigation/RootNavigator';
import { ThemeProvider, useAppTheme } from './src/context/ThemeContext';
import ErrorBoundary from './src/components/ErrorBoundary';
import { useBusinessConfig } from './src/lib/businessConfig';

import { supabase } from './src/lib/supabase';
import { useMaintenance } from '../src/utils/serviceAccess';
import { MaintenanceScreen, useMaintenanceForeground } from '../src/utils/MaintenanceScreen';

const readMaintenance = () => supabase.rpc('maintenance_status');
function ThemedApp() {
  const { dark } = useAppTheme();
  const { session, signIn, signOut } = useAuth();
  const maintenance = useMaintenance(readMaintenance, session?.user.id ?? null);
  useMaintenanceForeground(maintenance.refresh);
  return <><StatusBar style={maintenance.blocked || dark ? 'light' : 'dark'} />
    {maintenance.blocked && maintenance.state ? <MaintenanceScreen status={maintenance.state} refresh={maintenance.refresh}
      signIn={signIn} signOut={session ? signOut : undefined} /> : <CustomerRoutes />}
  </>;
}
function CustomerRoutes() { useBusinessConfig(); return <RootNavigator />; }

export default function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <ThemeProvider><AuthProvider><ThemedApp /></AuthProvider></ThemeProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}
