'use client';
/** Keeps the iPad's copy fresh and sends the orders typed offline once the internet is back. */
import { announce, clearSnapshot, getSnapshot, listQueue, putQueued, removeQueued, saveSnapshot } from './db';
import type { QueuedOrder, Snapshot } from './types';

const FRESH_MS = 10 * 60 * 1000;
let snapRunning: Promise<'ok' | 'auth' | 'error' | 'skip'> | null = null;
let syncRunning: Promise<SyncResult> | null = null;
export type SyncResult = { sent: number; failed: number; auth: boolean };

export const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** Downloads a new copy when the last one is older than 10 minutes (or always, with force). */
export function refreshSnapshot(force = false) {
  snapRunning ??= (async () => {
    try {
      if (!isOnline()) return 'skip' as const;
      const old = await getSnapshot();
      if (!force && old && Date.now() - new Date(old.at).getTime() < FRESH_MS) return 'skip' as const;
      const r = await fetch('/api/offline/snapshot', { cache: 'no-store', credentials: 'same-origin' });
      // signed out (or not staff any more): the measurements of the clients must not stay on the device
      if (r.status === 401 || r.status === 403) { await clearSnapshot(); announce(); return 'auth' as const; }
      if (!r.ok) return 'error' as const;
      const snap = (await r.json()) as Snapshot;
      if (snap?.version !== 1) return 'error' as const;
      await saveSnapshot(snap); announce();
      return 'ok' as const;
    } catch { return 'error' as const; } finally { setTimeout(() => { snapRunning = null; }, 0); }
  })();
  return snapRunning;
}

/** Sends every order waiting in the queue, one by one, keeping what was already made (client, measurements) between tries. */
export function syncQueue() {
  syncRunning ??= (async () => {
    const res: SyncResult = { sent: 0, failed: 0, auth: false };
    try {
      if (!isOnline()) return res;
      // orders sent more than 7 days ago leave the list
      for (const q of await listQueue()) if (q.state === 'done' && Date.now() - new Date(q.createdAt).getTime() > 7 * 864e5) await removeQueued(q.id);
      for (const q of await listQueue()) {
        if (q.state === 'done') continue;
        await putQueued({ ...q, state: 'syncing' }); announce();
        let r: Response;
        try {
          r = await fetch('/api/offline/sync', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) });
        } catch {
          await putQueued({ ...q, state: 'pending' }); announce(); break;   // the internet dropped again: try later
        }
        const body = (await r.json().catch(() => ({}))) as { error?: string; auth?: boolean; orderId?: string; orderNumber?: string; customerId?: string; profileId?: string };
        const next: QueuedOrder = { ...q, tries: q.tries + 1, customerId: body.customerId ?? q.customerId, profileId: body.profileId ?? q.profileId };
        if (r.ok && body.orderId) {
          await putQueued({ ...next, state: 'done', error: undefined, orderId: body.orderId, orderNumber: body.orderNumber ?? undefined }); res.sent++;
        } else if (r.status === 401) {
          await putQueued({ ...next, state: 'pending', error: body.error }); res.auth = true; announce(); break;
        } else if (r.status >= 500) {
          await putQueued({ ...next, state: 'pending', error: body.error }); announce(); break;   // server asleep or down: try later
        } else {
          await putQueued({ ...next, state: 'error', error: body.error ?? `HTTP ${r.status}` }); res.failed++;
        }
        announce();
      }
      if (res.sent) await refreshSnapshot(true);
      return res;
    } finally { setTimeout(() => { syncRunning = null; }, 0); }
  })();
  return syncRunning;
}

export const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
