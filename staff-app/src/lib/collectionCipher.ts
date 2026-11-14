// Web preview: ciphertext in AsyncStorage, non-extractable AES key in IndexedDB.
const keys = new Map<string, Promise<CryptoKey>>();
const bytesTo64 = (bytes: Uint8Array) => btoa(Array.from(bytes, value => String.fromCharCode(value)).join(''));
const from64 = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0));
async function openKeys(): Promise<IDBDatabase> {
  return new Promise((resolve,reject) => { const req=indexedDB.open('collection-encryption-keys',1); req.onupgradeneeded=()=>req.result.createObjectStore('keys'); req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); });
}
async function keyFor(user: string, create: boolean): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) throw new Error('A secure browser with IndexedDB is required to preserve encrypted collections.');
  const db=await openKeys();
  try {
    const candidate=create ? await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']) : null;
    return await new Promise((resolve,reject) => {
      const tx=db.transaction('keys',create?'readwrite':'readonly'); const store=tx.objectStore('keys'); const req=store.get(user); let key:CryptoKey;
      req.onsuccess=()=>{ key=req.result || candidate; if (!key) { tx.abort(); return; } if (!req.result) store.put(key,user); };
      tx.oncomplete=()=>resolve(key); tx.onerror=()=>reject(tx.error); tx.onabort=()=>reject(new Error('The device encryption key is missing. Keep the browser data intact and contact the office.'));
    });
  } finally { db.close(); }
}
async function getKey(user:string,create:boolean) { if (!keys.has(user)) keys.set(user,keyFor(user,create).catch(error=>{keys.delete(user);throw error;})); return keys.get(user)!; }
export function createCollectionCipher(resolveKey:(user:string,create:boolean)=>Promise<CryptoKey>){
 return {
 async encryptCollection(user:string,text:string):Promise<string>{
  const iv=crypto.getRandomValues(new Uint8Array(12));const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await resolveKey(user,true),new TextEncoder().encode(text)));
  const result=new Uint8Array(iv.length+encrypted.length);result.set(iv);result.set(encrypted,iv.length);return bytesTo64(result);
 },
 async decryptCollection(user:string,text:string):Promise<string>{const bytes=from64(text);return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},await resolveKey(user,false),bytes.slice(12)));}
 };
}
export const {encryptCollection,decryptCollection}=createCollectionCipher(getKey);
