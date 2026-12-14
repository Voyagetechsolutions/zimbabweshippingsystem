import AsyncStorage from '@react-native-async-storage/async-storage';
import {openDatabaseAsync} from 'expo-sqlite';
const database=(async()=>{const db=await openDatabaseAsync('collection-evidence-v1.db');await db.execAsync('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS evidence (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);');return db;})();
export default {
 async getItem(key:string){const db=await database;const row=await db.getFirstAsync<{value:string}>('SELECT value FROM evidence WHERE key=?',key);if(row)return row.value;
  const legacy=await AsyncStorage.getItem(key);if(legacy!==null)await db.runAsync('INSERT OR IGNORE INTO evidence(key,value) VALUES(?,?)',key,legacy);return legacy;},
 async setItem(key:string,value:string){await(await database).runAsync('INSERT INTO evidence(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,value);},
 async removeItem(key:string){await AsyncStorage.removeItem(key);await(await database).runAsync('DELETE FROM evidence WHERE key=?',key);},
 async getAllKeys(){const rows=await(await database).getAllAsync<{key:string}>('SELECT key FROM evidence');return [...new Set([...rows.map(r=>r.key),...await AsyncStorage.getAllKeys()])];},
};
