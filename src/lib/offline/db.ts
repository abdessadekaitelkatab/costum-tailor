'use client';
/** Tiny IndexedDB store on the iPad: one "kv" store (snapshot) and one "queue" store (orders typed offline). */
import type { QueuedOrder, Snapshot } from './types';

const DB = 'ct-offline', VERSION = 1;
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('no_indexeddb'));
  opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'id' });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opening = null; reject(r.error); };
  });
  return opening;
}
async function run<T>(store: 'kv' | 'queue', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const getSnapshot = () => run<Snapshot>('kv', 'readonly', (s) => s.get('snapshot') as IDBRequest<Snapshot>).catch(() => undefined);
export const saveSnapshot = (snap: Snapshot) => run('kv', 'readwrite', (s) => { s.put(snap, 'snapshot'); });
export const clearSnapshot = () => run('kv', 'readwrite', (s) => { s.delete('snapshot'); }).catch(() => undefined);

export const listQueue = async () => ((await run<QueuedOrder[]>('queue', 'readonly', (s) => s.getAll() as IDBRequest<QueuedOrder[]>).catch(() => [])) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
export const putQueued = (q: QueuedOrder) => run('queue', 'readwrite', (s) => { s.put(q); });
export const removeQueued = (id: string) => run('queue', 'readwrite', (s) => { s.delete(id); });

/** Lets every open page (banner, offline screen) refresh when the snapshot or the queue changes. */
export const CHANGED = 'ct-offline-changed';
export const announce = () => { try { window.dispatchEvent(new Event(CHANGED)); } catch { /* no window */ } };
