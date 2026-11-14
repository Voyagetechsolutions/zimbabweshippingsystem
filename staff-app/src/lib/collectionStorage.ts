import AsyncStorage from '@react-native-async-storage/async-storage';
import { encryptCollection, decryptCollection } from './collectionCipher';
const writes = new Map<string,Promise<void>>();
export async function readCollectionJSON<T=any>(user:string,key:string,raw?:string|null):Promise<T|null> {
  await writes.get(key);
  const stored=raw === undefined ? await AsyncStorage.getItem(key) : raw;
  if (!stored) return null;
  const envelope=JSON.parse(stored);
  if (envelope?.encryptedCollection !== 1) return envelope as T; // Legacy originals are read without deleting/migrating them.
  const value=JSON.parse(await decryptCollection(user,envelope.ciphertext));
  if (value.storageKey !== key) throw new Error('Encrypted collection record does not match this stop. Keep it intact.');
  return value.payload as T;
}
function serialize(key:string,action:()=>Promise<void>):Promise<void> {
  const next=(writes.get(key) || Promise.resolve()).catch(()=>undefined).then(action);
  writes.set(key,next); void next.finally(()=>{if(writes.get(key)===next)writes.delete(key);}).catch(()=>undefined); return next;
}
export function writeCollectionJSON(user:string,key:string,payload:unknown):Promise<void> {
  return serialize(key,async()=>{const ciphertext=await encryptCollection(user,JSON.stringify({storageKey:key,payload})); await AsyncStorage.setItem(key,JSON.stringify({encryptedCollection:1,ciphertext}));});
}
export function removeCollectionRecord(key:string):Promise<void> { return serialize(key,()=>AsyncStorage.removeItem(key)); }
