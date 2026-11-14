import { AESEncryptionKey, AESSealedData, aesEncryptAsync, aesDecryptAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
const keys = new Map<string, Promise<AESEncryptionKey>>();
async function keyFor(user: string, create: boolean): Promise<AESEncryptionKey> {
  const name = 'collection.aes.v1.' + user.replace(/[^a-zA-Z0-9._-]/g, '_');
  const existing = await SecureStore.getItemAsync(name);
  if (existing) return AESEncryptionKey.import(existing, 'hex');
  if (!create) throw new Error('The device encryption key is missing. Keep the app data intact and contact the office.');
  const key = await AESEncryptionKey.generate();
  await SecureStore.setItemAsync(name, await key.encoded('hex'), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  return key;
}
async function getKey(user: string, create: boolean) {
  if (!keys.has(user)) keys.set(user, keyFor(user, create).catch(error => { keys.delete(user); throw error; }));
  return keys.get(user)!;
}
export async function encryptCollection(user: string, text: string): Promise<string> {
  const sealed = await aesEncryptAsync(new TextEncoder().encode(text), await getKey(user, true));
  return sealed.combined('base64');
}
export async function decryptCollection(user: string, text: string): Promise<string> {
  const bytes = await aesDecryptAsync(AESSealedData.fromCombined(text), await getKey(user, false));
  return new TextDecoder().decode(bytes);
}
