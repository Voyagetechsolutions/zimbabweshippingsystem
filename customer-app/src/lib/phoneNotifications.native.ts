import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { supabase } from './supabase';

const configuredPush = Constants.expoConfig?.extra?.phonePush;
export const supportsPhoneNotifications = Constants.executionEnvironment !== 'storeClient'
  && (Platform.OS === 'ios' ? configuredPush?.ios === true : Platform.OS === 'android' && configuredPush?.android === true);
const tokenKey = 'customer-phone-notification-token';
let registration: Promise<boolean> | undefined;

if (supportsPhoneNotifications) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export function registerPhoneNotifications(requestPermission = false) {
  if (!supportsPhoneNotifications) return Promise.resolve(false);
  if (registration && !requestPermission) return registration;
  const previous = registration;
  registration = (async () => {
    await previous?.catch(() => false);
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('customer-updates', {
        name: 'Collection updates and offers',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const permission = await Notifications.getPermissionsAsync();
    const granted = permission.granted || (requestPermission && (await Notifications.requestPermissionsAsync()).granted);
    if (!granted) {
      await unregisterPhoneNotifications();
      return false;
    }
    const projectId = Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) throw new Error('The app is missing its notification project configuration.');
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const oldToken = await AsyncStorage.getItem(tokenKey);
    if (oldToken && oldToken !== token) await unregisterPhoneNotifications();
    // Save first so sign-out can remove the registration after a network retry.
    await AsyncStorage.setItem(tokenKey, token);
    const { error } = await supabase.rpc('set_customer_push_device', { p_token: token, p_enabled: true });
    if (error) throw error;
    return true;
  })().finally(() => { registration = undefined; });
  return registration;
}

export async function unregisterPhoneNotifications() {
  if (!supportsPhoneNotifications) return;
  const token = await AsyncStorage.getItem(tokenKey);
  if (!token) return;
  const { error } = await supabase.rpc('set_customer_push_device', { p_token: token, p_enabled: false });
  if (error) throw error;
  await AsyncStorage.removeItem(tokenKey);
}

export async function clearPhoneNotificationsOnSignOut() {
  await registration?.catch(() => false);
  await unregisterPhoneNotifications();
  if (supportsPhoneNotifications) {
    await Notifications.dismissAllNotificationsAsync();
    Notifications.clearLastNotificationResponse();
  }
}

export function listenForPhoneNotification(open: (id: string) => void) {
  if (!supportsPhoneNotifications) return () => {};
  const handle = (response: Notifications.NotificationResponse | null) => {
    const id = response?.notification.request.content.data?.notificationId;
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) return;
    Notifications.clearLastNotificationResponse();
    open(id);
  };
  const subscription = Notifications.addNotificationResponseReceivedListener(handle);
  handle(Notifications.getLastNotificationResponse());
  return () => subscription.remove();
}
