'use client';
import { useActionState, useCallback, useEffect, useRef, useState } from 'react';
import { unstable_rethrow, useParams } from 'next/navigation';
import { makeT, type Locale } from '@ct/shared';
import type { ActState } from '@/lib/actions/account';
import { readDraft, removeDraft, useDraftScope, writeDraft } from '@/lib/drafts';
import { changedFields, readFields, writeFields, type FieldMap } from '@/lib/form-fields';
import { DraftNotice } from './drafts';

/** Where a redirect thrown by a server action goes ("NEXT_REDIRECT;push;/fr/admin;307;"), or null for any other error. */
const redirectTo = (e: unknown) => {
  const d = (e as { digest?: unknown } | null)?.digest;
  return typeof d === 'string' && d.startsWith('NEXT_REDIRECT') ? d.split(';').slice(2, -2).join(';') : null;
};

/** Small wrapper: a form bound to a server action, showing its error / success message.
 *  What was typed stays when the server refuses it or cannot be reached (React empties a form after its action).
 *  With `draft` (staff pages) it is also kept on the device until it is saved. */
export function ActionForm({ action, children, className, submit, pendingLabel, resetOnOk, draft }: {
  action: (s: ActState, fd: FormData) => Promise<ActState>; children: React.ReactNode; className?: string; submit: string; pendingLabel: string; resetOnOk?: boolean;
  draft?: { id: string; label: string; /** fields shown next to the label in the list of drafts */ detailFrom?: string[]; detail?: string };
}) {
  const locale = ((useParams()?.locale as string) ?? 'fr') as Locale;
  const t = makeT(['fr', 'ar', 'en', 'de'].includes(locale) ? locale : 'fr');
  const scope = useDraftScope();
  const draftId = draft && scope ? draft.id : null;
  const form = useRef<HTMLFormElement>(null);
  const opened = useRef<FieldMap>({});
  const typed = useRef<FieldMap>({});
  const filling = useRef(false);
  const [round, setRound] = useState(0);   // a new number puts the form back as it opened
  const [restoredAt, setRestoredAt] = useState<number | null>(null);

  const forget = () => { if (scope && draftId) removeDraft(scope, draftId); setRestoredAt(null); };
  const [state, run, pending] = useActionState(async (s: ActState, fd: FormData): Promise<ActState> => {
    if (form.current) typed.current = readFields(form.current);
    try {
      const r = await action(s, fd);
      return r ? { ...r } : r;
    } catch (e) {
      const to = redirectTo(e);
      // saved and moving on; a session that ended goes to the sign-in page instead, and the draft stays
      if (to !== null && !/\/(login|first-password)\b|denied=1/.test(to)) forget();
      unstable_rethrow(e);
      return { error: t('draft.notSent') };
    }
  }, undefined);

  // fields that only appear after another choice are filled in the second pass
  const fill = useCallback((m: FieldMap) => {
    const pass = () => { filling.current = true; if (form.current) writeFields(form.current, m); filling.current = false; };
    pass();
    setTimeout(pass, 0);
  }, []);

  useEffect(() => {
    if (!form.current) return;
    opened.current = typed.current = readFields(form.current);
    const d = scope && draftId ? readDraft(scope, draftId) : null;
    if (!d) return;
    fill(d.data as FieldMap);
    setRestoredAt(d.at);
    const box = form.current.closest('details');
    if (box) box.open = true;
  }, [scope, draftId, round, fill]);

  useEffect(() => {
    if (state?.error) fill(typed.current);
    if (state?.ok) { forget(); if (resetOnOk) setRound((n) => n + 1); else if (form.current) opened.current = readFields(form.current); }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const keep = () => {
    if (!form.current) return;
    typed.current = readFields(form.current);
    if (!scope || !draft || filling.current) return;
    const data = changedFields(typed.current, opened.current);
    if (!data) return removeDraft(scope, draft.id);
    const detail = [draft.detail, ...(draft.detailFrom ?? []).map((n) => typed.current[n])].filter(Boolean).join(' ');
    writeDraft(scope, { id: draft.id, label: draft.label, detail: detail || undefined, data });
  };

  return (
    <form ref={form} action={run} className={className} key={round} onInput={keep} onChange={keep}>
      <DraftNotice locale={locale} at={restoredAt} onDiscard={() => { forget(); setRound((n) => n + 1); }} />
      {children}
      {state?.error && <p className="text-sm text-danger mt-3" role="alert">{state.error}</p>}
      {state?.ok && <p className="text-sm text-ok mt-3" role="status">{state.ok}</p>}
      <button className="btn btn-primary mt-5" disabled={pending}>{pending ? pendingLabel : submit}</button>
    </form>
  );
}
export function ConfirmButton({ label, confirm, className }: { label: string; confirm: string; className?: string }) {
  return <button className={className ?? 'text-sm text-danger underline'} onClick={(e) => { if (!window.confirm(confirm)) e.preventDefault(); }}>{label}</button>;
}
