'use client';
import { useSyncExternalStore } from 'react';
import type { BagItem } from '@ct/shared';
const KEY = 'ct_bag_v1';
const listeners = new Set<() => void>();
let cache: BagItem[] | null = null;
function read(): BagItem[] {
  if (cache) return cache;
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); cache = Array.isArray(v) ? v : []; } catch { cache = []; }
  return cache!;
}
function write(items: BagItem[]) {
  cache = items;
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* storage unavailable */ }
  listeners.forEach((l) => l());
}
const EMPTY: BagItem[] = [];
export function useBag() {
  return useSyncExternalStore((cb) => { listeners.add(cb); const s = (e: StorageEvent) => { if (e.key === KEY) { cache = null; cb(); } }; window.addEventListener('storage', s); return () => { listeners.delete(cb); window.removeEventListener('storage', s); }; }, read, () => EMPTY);
}
export const bag = {
  add(item: Omit<BagItem, 'key'>) { write([...read(), { ...item, key: crypto.randomUUID() }]); },
  update(key: string, patch: Partial<BagItem>) { write(read().map((i) => (i.key === key ? { ...i, ...patch } : i))); },
  remove(key: string) { write(read().filter((i) => i.key !== key)); },
  clear() { write([]); },
};
