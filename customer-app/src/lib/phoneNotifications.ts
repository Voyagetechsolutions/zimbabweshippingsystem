export const supportsPhoneNotifications = false;
export async function registerPhoneNotifications(_requestPermission = false) { return false; }
export async function clearPhoneNotificationsOnSignOut() {}
export function listenForPhoneNotification(_open: (id: string) => void) { return () => {}; }
