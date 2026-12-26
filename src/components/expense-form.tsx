'use client';
import { useActionState, useEffect, useState } from 'react';
import { EXPENSE_CATEGORIES, MONEY_METHODS, makeT, type Locale } from '@ct/shared';
import { supabaseBrowser } from '@/lib/supabase/client';
import { addExpense } from '@/lib/actions/cash';

const METHOD_KEY = { cash: 'caisse.cash', card_terminal: 'caisse.card', bank_transfer: 'caisse.transfer', cheque: 'caisse.cheque' } as const;

/** New expense: optional receipt photo goes to the staff member's private folder first, then the row is saved. */
export function ExpenseForm({ locale, atelier, day }: { locale: Locale; atelier: string; day: string }) {
  const t = makeT(locale);
  const [state, run, pending] = useActionState(addExpense, undefined);
  const [path, setPath] = useState('');
  const [upErr, setUpErr] = useState(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => { if (state?.ok) setPath(''); }, [state]);
  async function upload(file: File | undefined) {
    setPath(''); setUpErr(false);
    if (!file) return;
    const sb = supabaseBrowser();
    const { data: { user } } = sb ? await sb.auth.getUser() : { data: { user: null } };
    if (!sb || !user) { setUpErr(true); return; }
    setUploading(true);
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
    const p = `${user.id}/expenses/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from('private').upload(p, file, { contentType: file.type || undefined, upsert: false });
    setUploading(false);
    if (error) setUpErr(true); else setPath(p);
  }
  return (
    <form action={run} className="grid gap-3 sm:grid-cols-2" key={state?.ok ? `${state.ok}${Date.now()}` : undefined}>
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="atelier" value={atelier} /><input type="hidden" name="receipt_path" value={path} />
      <div><label className="label" htmlFor="ex-cat">{t('caisse.category')}</label>
        <select id="ex-cat" name="category" className="field" defaultValue="supplies">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`caisse.cat_${c}`)}</option>)}</select></div>
      <div><label className="label" htmlFor="ex-amt">{t('caisse.amount')}</label><input id="ex-amt" name="amount" inputMode="decimal" required className="field" placeholder="0" /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="ex-label">{t('caisse.label')}</label><input id="ex-label" name="label" required maxLength={200} className="field" placeholder={t('caisse.labelPh')} /></div>
      <div><label className="label" htmlFor="ex-m">{t('caisse.method')}</label>
        <select id="ex-m" name="method" className="field" defaultValue="cash">{MONEY_METHODS.map((m) => <option key={m} value={m}>{t(METHOD_KEY[m])}</option>)}</select></div>
      <div><label className="label" htmlFor="ex-day">{t('caisse.date')}</label><input id="ex-day" name="spent_on" type="date" defaultValue={day} className="field" /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="ex-file">{t('caisse.receipt')}</label>
        <input id="ex-file" type="file" accept="image/*,application/pdf" capture="environment" className="block w-full text-sm file:me-3 file:rounded-full file:border-0 file:bg-ink file:px-4 file:py-2 file:text-ivory" onChange={(e) => void upload(e.target.files?.[0])} />
        {upErr && <p className="text-xs text-danger mt-1">{t('caisse.uploadError')}</p>}</div>
      <div className="sm:col-span-2"><label className="label" htmlFor="ex-note">{t('caisse.note')}</label><input id="ex-note" name="note" maxLength={1000} className="field" /></div>
      <div className="sm:col-span-2">
        {state?.error && <p className="text-sm text-danger mb-2" role="alert">{state.error}</p>}
        {state?.ok && <p className="text-sm text-ok mb-2" role="status">{state.ok}</p>}
        <button className="btn btn-primary" disabled={pending || uploading}>{pending || uploading ? t('common.saving') : t('caisse.addExpense')}</button>
      </div>
    </form>
  );
}
