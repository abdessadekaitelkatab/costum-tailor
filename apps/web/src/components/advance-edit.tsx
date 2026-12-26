'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatDate, formatMoney, isForeignCurrency, makeT, type FxRates, type Locale, type TKey } from '@ct/shared';
import { saveAdvance } from '@/lib/actions/admin';
import { Icon } from './lux-icons';
import { toast } from './lux-ui';
import { emptyPay, PayAmount, payIncomplete, payInput, Received } from './pay-amount';

type Row = { id: string; amount: number; method: string; day: string; received_currency?: string | null; received_amount?: number | null; fx_rate?: number | null };
const METHODS = ['cash', 'card_terminal', 'bank_transfer', 'cheque', 'in_store', 'cash_on_delivery'];

/** The advance of a saved order, new or old: add it, correct it (amount, method, day) or remove it with 0. */
export function AdvanceEdit({ locale, orderId, rows, today, defaultMethod, rates, due }: { locale: Locale; orderId: string; rows: Row[]; today: string; defaultMethod: string; rates: FxRates; /** balance due, in MAD */ due: number }) {
  const t = makeT(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<string | null>(null); // a payment id, or 'new'
  const [pay, setPay] = useState(emptyPay);
  const [method, setMethod] = useState('cash');
  const [day, setDay] = useState(today);
  const [msg, setMsg] = useState<string | null>(null);
  const methods = METHODS.includes(method) ? METHODS : [method, ...METHODS];

  function edit(r: Row | null) {
    setPay(!r ? emptyPay : isForeignCurrency(r.received_currency) ? { amount: String(r.received_amount), currency: r.received_currency, rate: String(r.fx_rate) } : { ...emptyPay, amount: String(r.amount) }); setMethod(r?.method ?? (METHODS.includes(defaultMethod) ? defaultMethod : 'cash')); setDay(r?.day ?? today);
    setMsg(null); setOpen(r?.id ?? 'new');
  }
  function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    start(async () => {
      const r = await saveAdvance({ locale, orderId, paymentId: open === 'new' ? null : open, ...payInput(pay), amount: pay.amount, method, day });
      if (r.error) { setMsg(r.error); return; }
      toast(r.ok ?? t('common.saved')); setOpen(null); router.refresh();
    });
  }
  const form = (
    <form onSubmit={save} className="mt-3 space-y-2" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(null); }}>
      <PayAmount id="adv-amount" locale={locale} label={t('advance.amount')} rates={rates} value={pay} onChange={setPay} required autoFocus
        room={due + (rows.find((r) => r.id === open)?.amount ?? 0)} />
      <div className="grid gap-2">
        <div className="min-w-0"><label className="label" htmlFor="adv-method">{t('admin.method')}</label>
          <select id="adv-method" className="field" value={method} onChange={(e) => setMethod(e.target.value)}>{methods.map((m) => <option key={m} value={m}>{t(`payment.${m}` as TKey)}</option>)}</select></div>
        <div className="min-w-0"><label className="label" htmlFor="adv-day">{t('advance.day')}</label>
          <input id="adv-day" type="date" className="field" required max={today} value={day} onChange={(e) => setDay(e.target.value)} /></div>
      </div>
      <p className="text-xs text-stone">{t(open === 'new' ? 'advance.hintNew' : 'advance.hint')}</p>
      {msg && <p className="text-sm text-danger" role="alert">{msg}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary btn-sm" disabled={pending || !pay.amount.trim() || payIncomplete(pay)}>{pending ? t('common.saving') : t('common.save')}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setOpen(null)}>{t('common.cancel')}</button>
      </div>
    </form>
  );
  return (
    <div className="border border-gold/50 rounded-lg p-3">
      <h3 className="label !mb-1">{t('advance.title')}</h3>
      {rows.length === 0 && open !== 'new' && <p className="text-stone">{t('advance.none')}</p>}
      <ul className="space-y-2">{rows.map((r) => (
        <li key={r.id}>
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0"><span className="num text-lg">{formatMoney(r.amount, locale)}</span><Received p={r} /><span className="block text-xs text-stone">{formatDate(`${r.day}T12:00:00Z`, locale)} · {t(`payment.${r.method}` as TKey)}</span></p>
            {open !== r.id && <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => edit(r)}>{t('advance.edit')}</button>}
          </div>
          {open === r.id && form}
        </li>
      ))}</ul>
      {open === 'new' ? form : rows.length === 0 && <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={() => edit(null)}><Icon name="plus" size={14} />{t('advance.add')}</button>}
    </div>
  );
}
