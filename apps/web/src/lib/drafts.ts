'use client';
/** Unfinished entries kept on the device (localStorage): written at every keystroke, so a cut connection, a server
 *  error page, a reload or a closed app never loses what staff typed. One draft per form, separate for each account,
 *  erased once the entry is saved on the server (or after 14 days). */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export interface Draft { id: string; at: number; label: string; detail?: string; href: string; data: unknown; stamp?: string; view?: string }

const PREFIX = 'ct-draft:';
const MAX_AGE = 14 * 864e5;
export const DRAFTS_CHANGED = 'ct-drafts-changed';
/** Drafts of the offline screen: like its queue of orders, they belong to the device. */
export const DEVICE_SCOPE = 'device';

/** The signed-in staff account the drafts belong to; null (client pages) = nothing is kept. */
export const DraftScope = createContext<string | null>(null);
export const useDraftScope = () => useContext(DraftScope);

const keyOf = (scope: string, id: string) => `${PREFIX}${scope}:${id}`;
const announce = () => window.dispatchEvent(new Event(DRAFTS_CHANGED));

function parse(raw: string | null): Draft | null {
  try {
    const d = JSON.parse(raw ?? 'null') as Draft | null;
    return d && typeof d.at === 'number' && Date.now() - d.at < MAX_AGE ? d : null;
  } catch { return null; }
}
export function readDraft(scope: string, id: string): Draft | null {
  try { return parse(localStorage.getItem(keyOf(scope, id))); } catch { return null; }
}
export function writeDraft(scope: string, d: Omit<Draft, 'at' | 'href'>) {
  try { localStorage.setItem(keyOf(scope, d.id), JSON.stringify({ ...d, at: Date.now(), href: location.pathname + location.search })); announce(); } catch { /* storage full or refused */ }
}
export function removeDraft(scope: string, id: string) {
  try { if (localStorage.getItem(keyOf(scope, id)) === null) return; localStorage.removeItem(keyOf(scope, id)); announce(); } catch { /* storage refused */ }
}
/** Drafts of this account, latest first. Expired drafts of every account leave the device here. */
export function listDrafts(scope: string): Draft[] {
  const out: Draft[] = [];
  try {
    for (const k of Object.keys(localStorage).filter((x) => x.startsWith(PREFIX))) {
      const d = parse(localStorage.getItem(k));
      if (!d) localStorage.removeItem(k);
      else if (k.startsWith(`${PREFIX}${scope}:`)) out.push(d);
    }
  } catch { /* storage refused */ }
  return out.sort((a, b) => b.at - a.at);
}

/** The drafts of these scopes, kept up to date while the page is open. null until the device has been read. */
export function useDrafts(...scopes: string[]): (Draft & { scope: string })[] | null {
  const [items, setItems] = useState<(Draft & { scope: string })[] | null>(null);
  const key = scopes.join('|');
  useEffect(() => {
    const load = () => setItems(key.split('|').flatMap((scope) => listDrafts(scope).map((d) => ({ ...d, scope }))).sort((a, b) => b.at - a.at));
    load();
    window.addEventListener(DRAFTS_CHANGED, load); window.addEventListener('storage', load);
    return () => { window.removeEventListener(DRAFTS_CHANGED, load); window.removeEventListener('storage', load); };
  }, [key]);
  return items;
}

/** Keeps the state of a form as a draft and puts it back when the form is opened again.
 *  `value` is everything typed; nothing is kept while it is still what the form opened with.
 *  `view` (the step on screen) is kept along, but does not make a draft by itself.
 *  `stamp` describes what the form opened from: a draft made from something else is not put back. */
export function useDraft<T>(o: { id: string | null; scope?: string | null; label: string; detail?: string; value: T; view?: string; stamp?: string; restore: (value: T, view?: string) => void }) {
  const account = useDraftScope();
  const scope = o.scope === undefined ? account : o.scope;
  const json = JSON.stringify(o.value);
  const [initial] = useState(json);
  const last = useRef(json);
  const lastView = useRef(o.view);
  const putBack = useRef<{ json: string; view?: string } | null>(null);
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const { id, label, detail, view, stamp } = o;

  useEffect(() => {
    if (!scope || !id) return;
    const d = readDraft(scope, id);
    if (!d || d.stamp !== stamp) return;
    putBack.current = { json: JSON.stringify(d.data), view: d.view };
    o.restore(d.data as T, d.view);
    setRestoredAt(d.at);
  }, [scope, id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!scope || !id) return;
    const typed = json !== last.current, moved = view !== lastView.current;
    if (!typed && !moved) return;   // just opened, or just saved: nothing new
    last.current = json; lastView.current = view;
    // the draft just put back is already on the device: its date must not change
    if (putBack.current && json === putBack.current.json && (view === putBack.current.view || !putBack.current.view)) { putBack.current = null; return; }
    if (json === initial) { if (typed) removeDraft(scope, id); return; }
    if (typed || readDraft(scope, id)) writeDraft(scope, { id, label, detail, stamp, data: JSON.parse(json), view });
  }, [scope, id, json, view]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The entry is saved on the server: the draft is not needed any more. */
  const clear = useCallback(() => { if (scope && id) removeDraft(scope, id); setRestoredAt(null); }, [scope, id]);
  /** "Start again": forget the draft and put back the form as it opened. */
  const discard = () => { clear(); o.restore(JSON.parse(initial) as T); };
  return { restoredAt, clear, discard };
}
