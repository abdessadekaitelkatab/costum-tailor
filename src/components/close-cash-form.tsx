'use client';
import { useActionState } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { closeCash } from '@/lib/actions/cash';

export function CloseCashForm({ locale, atelier, day, again }: { locale: Locale; atelier: string; day: string; again: boolean }) {
  const t = makeT(locale);
  const [state, run, pending] = useActionState(closeCash, undefined);
  return (
    <form action={run} className="grid gap-3 mt-3">
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="atelier" value={atelier} /><input type="hidden" name="day" value={day} />
      <div><label className="label" htmlFor="cc-count">{t('caisse.counted')}</label><input id="cc-count" name="counted" inputMode="decimal" required className="field" placeholder="0" /></div>
      <div><label className="label" htmlFor="cc-note">{t('caisse.note')}</label><input id="cc-note" name="note" maxLength={1000} className="field" /></div>
      {state?.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
      {state?.ok && <p className="text-sm text-ok" role="status">{state.ok}</p>}
      <button className={`btn ${again ? 'btn-ghost' : 'btn-primary'}`} disabled={pending}>{pending ? t('common.saving') : again ? t('caisse.reclose') : t('caisse.close')}</button>
    </form>
  );
}
