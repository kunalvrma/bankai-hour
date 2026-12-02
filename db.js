// db.js — IndexedDB wrapper. Database "bankaihour", version 1, three stores.
const DB_NAME = 'bankaihour';
const DB_VERSION = 1;
export const STORES = ['activities', 'sessions', 'settings'];

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('activities')) db.createObjectStore('activities', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database is blocked by another tab.'));
  });
  return dbPromise;
}

function run(store, mode, fn) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    let result;
    const req = fn(tx.objectStore(store));
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  }));
}

export const getAll = store => run(store, 'readonly', os => os.getAll());
export const get = (store, key) => run(store, 'readonly', os => os.get(key));
export const put = (store, value) => run(store, 'readwrite', os => os.put(value));
export const del = (store, key) => run(store, 'readwrite', os => os.delete(key));
export const count = store => run(store, 'readonly', os => os.count());

export const uuid = () => (globalThis.crypto && crypto.randomUUID)
  ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 3) | 8).toString(16);
    });

// settings store rows are { key, value }
export async function getSetting(key) {
  const row = await get('settings', key);
  return row ? row.value : undefined;
}
export const setSetting = (key, value) => put('settings', { key, value });

export async function dumpAll() {
  const [activities, sessions, settings] = await Promise.all(STORES.map(getAll));
  return { activities, sessions, settings };
}

// Replace every store in ONE transaction: either all of it lands or none of it.
export async function replaceAll(data) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    for (const name of STORES) {
      const os = tx.objectStore(name);
      os.clear();
      for (const row of data[name]) os.put(row);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Restore aborted'));
  });
}

const SEED = [
  ['phone', 'English speaking practice', 'Speak on a topic aloud for 5 minutes, record, and listen back.'],
  ['phone', 'Pronunciation drill', 'Read an article aloud slowly, focusing on clear sounds.'],
  ['phone', 'Public speaking script', 'Write and rehearse a 2-minute talk.'],
  ['phone', 'Vocabulary in context', 'Learn 5 new words and use each in a spoken sentence.'],
  ['phone', 'Singing lesson video', 'Follow a beginner singing tutorial.'],
  ['phone', 'Dance tutorial study', 'Watch and break down a beginner choreography.'],
  ['room', 'Dance practice', 'Learn and repeat one beginner routine.'],
  ['room', 'Posture and mobility', 'Wall stands, shoulder and neck mobility, core holds.'],
  ['room', 'Voice depth practice', 'Chest resonance and breathing exercises.'],
  ['room', 'Singing practice', 'Warm-ups and one song.'],
  ['room', 'Mirror speaking', 'Practice speech with eye contact and gestures in front of a mirror.'],
  ['room', 'Shadow boxing', 'Footwork and basic combinations.'],
  ['outside', 'MMA conditioning', 'Bag work, skipping, or a bodyweight circuit.'],
  ['outside', 'MMA technique practice', 'Drill basic strikes and defense.'],
  ['outside', 'Walk and talk', 'A brisk walk while speaking English aloud or practicing a talk.'],
  ['outside', 'Open-air voice or singing practice', 'Voice or singing work outdoors, projecting without a mic.'],
];

// First run only: seed when the activities store is empty.
export async function seedIfEmpty() {
  if ((await count('activities')) > 0) return false;
  const now = new Date().toISOString();
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('activities', 'readwrite');
    const os = tx.objectStore('activities');
    for (const [context, name, description] of SEED) {
      os.put({ id: uuid(), name, description, context, enabled: true, createdAt: now });
    }
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
  return true;
}
