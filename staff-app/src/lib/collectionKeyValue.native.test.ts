import {expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({db:null as any,legacy:new Map<string,string>()}));
vi.mock('@react-native-async-storage/async-storage',()=>({default:{getItem:async(k:string)=>state.legacy.get(k)||null,removeItem:async(k:string)=>{state.legacy.delete(k);},getAllKeys:async()=>[...state.legacy.keys()]}}));
vi.mock('expo-sqlite',async()=>{
 const {createRequire}=await import('node:module');const {DatabaseSync}=createRequire(import.meta.url)('node:sqlite');
 state.db ||= new DatabaseSync(':memory:');
 return {openDatabaseAsync:async()=>({execAsync:async(sql:string)=>state.db.exec(sql),runAsync:async(sql:string,...params:any[])=>state.db.prepare(sql).run(...params),getFirstAsync:async(sql:string,...params:any[])=>state.db.prepare(sql).get(...params),getAllAsync:async(sql:string,...params:any[])=>state.db.prepare(sql).all(...params)})};
});
it('retains legacy encrypted records, restores SQLite records after reload and prevents cleared money from resurrecting',async()=>{
 const original=JSON.stringify({encryptedCollection:1,ciphertext:'original-evidence'});const key='driver-collection-pending:driver:stop';state.legacy.set(key,original);
 let store=(await import('./collectionKeyValue.native')).default;
 expect(await store.getItem(key)).toBe(original);expect(state.legacy.get(key)).toBe(original);
 const acknowledged=JSON.stringify({encryptedCollection:1,ciphertext:'newer-evidence'});await store.setItem(key,acknowledged);
 vi.resetModules();store=(await import('./collectionKeyValue.native')).default;
 expect(await store.getItem(key)).toBe(acknowledged);expect(await store.getAllKeys()).toContain(key);
 await store.removeItem(key);expect(await store.getItem(key)).toBeNull();expect(state.legacy.has(key)).toBe(false);
});
