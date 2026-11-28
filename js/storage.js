// IndexedDB wrapper: database 'wobble' v1. Falls back to memory if IndexedDB is unavailable.
const DB_NAME = 'wobble';
const STORES = { profiles: 'id', packs: 'id', photos: 'id', settings: 'key' };
let dbPromise = null;
const mem = {}; // fallback

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const [name, keyPath] of Object.entries(STORES)) {
            if (!db.objectStoreNames.contains(name)) {
              const st = db.createObjectStore(name, { keyPath });
              if (name === 'photos') st.createIndex('packId', 'packId');
            }
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

/** Opens the database (safe to call many times). @returns {Promise<boolean>} true when real IndexedDB is used */
export async function openDB() {
  return !!(await open());
}

async function run(store, mode, fn) {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const memStore = (s) => (mem[s] ||= new Map());

/** @returns {Promise<any>} record or undefined */
export async function get(store, key) {
  if (!(await open())) return memStore(store).get(key);
  return run(store, 'readonly', (s) => s.get(key));
}
/** Insert or replace a record (key from its keyPath). */
export async function put(store, value) {
  if (!(await open())) { memStore(store).set(value[STORES[store]], value); return; }
  await run(store, 'readwrite', (s) => s.put(value));
}
/** Delete a record. */
export async function del(store, key) {
  if (!(await open())) { memStore(store).delete(key); return; }
  await run(store, 'readwrite', (s) => s.delete(key));
}
/** @returns {Promise<any[]>} every record in a store */
export async function all(store) {
  if (!(await open())) return [...memStore(store).values()];
  return run(store, 'readonly', (s) => s.getAll());
}
/** Ask the browser not to evict our data. */
export async function requestPersistence() {
  try { return await navigator.storage?.persist?.(); } catch (e) { return false; }
}
