'use client';
import { useState } from 'react';
import { unstable_rethrow, useRouter } from 'next/navigation';
import { ATELIERS, formatMoney, makeT, type FxRates, type Locale, type TKey } from '@ct/shared';
import { staffPlaceRetoucheAction } from '@/lib/actions/admin';
import { useDraft } from '@/lib/drafts';
import { DraftNotice } from './drafts';
import { Icon } from '@/components/lux-icons';
import { startNavProgress } from './nav-progress';
import { emptyPay, PayAmount, payIncomplete, payInput, payMad } from './pay-amount';

const num = (x: string) => { const v = Number(x.replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : 0; };

/** Alteration taken at the counter: one line per job with its price, dates, advance and handover. */
export function RetoucheForm({ locale, customerId, customerName, atelier: initialAtelier, payments, rates }: { locale: Locale; customerId: string; customerName?: string; atelier: string; payments: string[]; rates: FxRates }) {
  const t = makeT(locale);
  const router = useRouter();
  const [lines, setLines] = useState([{ label: '', price: '' }]);
  const [atelier, setAtelier] = useState(initialAtelier);
  const [payment, setPayment] = useState(payments[0] ?? '');
  const [delivery, setDelivery] = useState<'pickup' | 'delivery'>('pickup');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [fittingAt, setFittingAt] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [adv, setAdv] = useState(emptyPay);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const draft = useDraft({ id: `retouche-new:${customerId}`, label: t('work.newRetouche'), detail: customerName,
    value: { lines, atelier, payment, delivery, address, city, fittingAt, dueAt, advance: adv.amount, advCurrency: adv.currency, advRate: adv.rate, notes },
    restore: (d) => { setLines(d.lines); setAtelier(d.atelier); setPayment(payments.includes(d.payment) ? d.payment : payments[0] ?? ''); setDelivery(d.delivery); setAddress(d.address); setCity(d.city);
      setFittingAt(d.fittingAt); setDueAt(d.dueAt); setAdv({ amount: d.advance, currency: d.advCurrency ?? 'MAD', rate: d.advRate ?? '' }); setNotes(d.notes); } });
  const filled = lines.filter((l) => l.label.trim());
  const total = filled.reduce((a, l) => a + num(l.price), 0);
  const set = (i: number, k: 'label' | 'price', v: string) => setLines((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: k === 'price' ? v.replace(/[^\d.,]/g, '') : v } : x)));
  const paid = payInput(adv);
  const ok = !payIncomplete(adv) && filled.length > 0 && atelier && payment && !(delivery === 'delivery' && (!address.trim() || !city.trim()));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true); setMsg(null);
    const r = await staffPlaceRetoucheAction({ locale, customerId, lines: filled.map((l) => ({ label: l.label.trim(), price: num(l.price) })), atelier, payment, notes, delivery, address, city, fittingAt, dueAt, advance: paid.amount, advanceCurrency: paid.currency, advanceRate: paid.rate })
      .catch((x: unknown) => { setBusy(false); unstable_rethrow(x); return { error: t('draft.orderNotSent'), orderId: undefined, waSent: undefined }; });
    setBusy(false);
    if (r.error) { setMsg(r.error); return; }
    draft.clear();
    startNavProgress(); router.push(`/${locale}/admin/orders/${r.orderId}?new=1${r.waSent ? '&wa=1' : ''}`);
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-6">
      <DraftNotice locale={locale} at={draft.restoredAt} onDiscard={draft.discard} />
      <fieldset>
        <legend className="label">{t('work.atelier')}</legend>
        <div className="flex gap-2 max-w-md">{ATELIERS.map((c) => <button key={c} type="button" aria-pressed={atelier === c} onClick={() => setAtelier(c)} className={`flex-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 border rounded-lg text-sm ${atelier === c ? 'bg-ink text-ivory border-ink' : 'hairline bg-white hover:border-gold'}`}><Icon name="pin" size={15} />{t(`work.${c}`)}</button>)}</div>
      </fieldset>

      <section className="card !shadow-none p-5 sm:p-6">
        <h2 className="label flex items-center gap-2"><Icon name="scissors" size={15} className="text-gold-dark" />{t('work.lines')}</h2>
        <div className="space-y-3 mt-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_7.5rem_auto] gap-2 items-end border-b border-line pb-3 sm:border-0 sm:pb-0">
              <div className="col-span-2 sm:col-span-1"><label className="label sr-only" htmlFor={`rl-${i}`}>{t('work.lineLabel')}</label>
                <input id={`rl-${i}`} className="field" maxLength={200} value={l.label} placeholder={t('work.linePh')} onChange={(e) => set(i, 'label', e.target.value)} /></div>
              <div><label className="label sr-only" htmlFor={`rp-${i}`}>{t('work.linePrice')}</label>
                <input id={`rp-${i}`} className="field text-end" inputMode="decimal" value={l.price} placeholder="0" onChange={(e) => set(i, 'price', e.target.value)} aria-label={t('work.linePrice')} /></div>
              <button type="button" className="icon-btn !w-10 !h-10" aria-label={t('work.removeLine')} title={t('work.removeLine')} disabled={lines.length === 1} onClick={() => setLines((xs) => xs.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
          <button type="button" className="btn btn-ghost btn-sm" disabled={lines.length >= 20} onClick={() => setLines((xs) => [...xs, { label: '', price: '' }])}><Icon name="plus" size={14} />{t('work.addLine')}</button>
          <p className="text-sm"><span className="text-stone">{t('common.total')} :</span> <span className="font-serif text-2xl ms-1">{formatMoney(total, locale)}</span></p>
        </div>
      </section>

      <div className="grid sm:grid-cols-2 gap-4">
        <div><label className="label" htmlFor="r-pay">{t('shop.payment')}</label>
          <select id="r-pay" className="field" value={payment} onChange={(e) => setPayment(e.target.value)}>{payments.map((c) => <option key={c} value={c}>{t(`payment.${c}` as TKey)}</option>)}</select></div>
        <div><PayAmount id="r-adv" locale={locale} label={t('shop.advance')} rates={rates} value={adv} onChange={setAdv} room={total} />
          <p className="text-xs text-stone mt-1">{t('account.remaining')} : {formatMoney(Math.max(0, total - payMad(adv, total)), locale)}</p></div>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div><label className="label" htmlFor="r-fit">{t('shop.fittingAt')}</label><input id="r-fit" type="datetime-local" className="field" value={fittingAt} onChange={(e) => setFittingAt(e.target.value)} /></div>
        <div><label className="label" htmlFor="r-due">{t('shop.dueAt')}</label><input id="r-due" type="datetime-local" className="field" value={dueAt} min={fittingAt || undefined} onChange={(e) => setDueAt(e.target.value)} /></div>
      </div>
      <fieldset>
        <legend className="label">{t('shop.handover')}</legend>
        <div className="flex gap-2">{(['pickup', 'delivery'] as const).map((d) => <button key={d} type="button" aria-pressed={delivery === d} onClick={() => setDelivery(d)} className={`px-4 py-2.5 border rounded-lg text-sm ${delivery === d ? 'bg-ink text-ivory border-ink' : 'hairline bg-white hover:border-gold'}`}>{t(`shop.${d}`)}</button>)}</div>
        {delivery === 'delivery' && <div className="grid sm:grid-cols-[2fr_1fr] gap-3 mt-3">
          <div><label className="label" htmlFor="r-addr">{t('shop.address')}</label><input id="r-addr" className="field" maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} /></div>
          <div><label className="label" htmlFor="r-city">{t('shop.city')}</label><input id="r-city" className="field" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} /></div>
        </div>}
      </fieldset>
      <div><label className="label" htmlFor="r-notes">{t('shop.orderNotes')}</label><textarea id="r-notes" className="field min-h-20" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      {msg && <p className="text-sm text-danger" role="alert">{msg}</p>}
      <button className="btn btn-primary" disabled={!ok || busy}>{busy ? t('common.saving') : t('work.placeRetouche')}</button>
    </form>
  );
}
