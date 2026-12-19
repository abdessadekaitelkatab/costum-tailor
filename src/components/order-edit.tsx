'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatMoney, makeT, type Locale } from '@ct/shared';
import { updateRetoucheAction } from '@/lib/actions/order-pieces';
import { Icon } from './lux-icons';
import { toast } from './lux-ui';

/** Pickup or delivery, with the address only when it is a delivery (inside the server form of the order page). */
export function HandoverFields({ locale, method, address, city }: { locale: Locale; method: string; address: string; city: string }) {
  const t = makeT(locale);
  const [m, setM] = useState(method === 'delivery' ? 'delivery' : 'pickup');
  return (
    <fieldset>
      <legend className="label">{t('shop.handover')}</legend>
      <input type="hidden" name="delivery" value={m} />
      <div className="flex gap-2">{(['pickup', 'delivery'] as const).map((d) => (
        <button key={d} type="button" aria-pressed={m === d} onClick={() => setM(d)} className={`flex-1 px-3 py-2 border rounded-lg text-sm ${m === d ? 'bg-ink text-ivory border-ink' : 'hairline bg-white hover:border-gold'}`}>{t(`shop.${d}`)}</button>
      ))}</div>
      {m === 'delivery' && <div className="grid gap-2 mt-2">
        <div><label className="label" htmlFor="ho-addr">{t('shop.address')}</label><input id="ho-addr" name="address" required maxLength={300} defaultValue={address} className="field !min-h-10" /></div>
        <div><label className="label" htmlFor="ho-city">{t('shop.city')}</label><input id="ho-city" name="city" required maxLength={80} defaultValue={city} className="field !min-h-10" /></div>
      </div>}
    </fieldset>
  );
}

const num = (x: string) => { const v = Number(x.replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : 0; };

/** The jobs and prices of a saved alteration (retouche) order. */
export function RetoucheEdit({ locale, orderId, lines: initial }: { locale: Locale; orderId: string; lines: { label: string; price: number }[] }) {
  const t = makeT(locale);
  const router = useRouter();
  const [lines, setLines] = useState(initial.length ? initial.map((l) => ({ label: l.label, price: String(l.price ?? '') })) : [{ label: '', price: '' }]);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const filled = lines.filter((l) => l.label.trim());
  const total = filled.reduce((a, l) => a + num(l.price), 0);
  const set = (i: number, k: 'label' | 'price', v: string) => setLines((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: k === 'price' ? v.replace(/[^\d.,]/g, '') : v } : x)));
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!filled.length) return;
    setMsg(null);
    start(async () => {
      const r = await updateRetoucheAction({ locale, orderId, lines: filled.map((l) => ({ label: l.label.trim(), price: num(l.price) })) });
      if (r.error) { setMsg(r.error); return; }
      toast(r.ok ?? t('common.saved')); router.refresh();
    });
  }
  return (
    <form onSubmit={save} className="mt-4 space-y-3">
      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_6.5rem_auto] gap-2 items-center">
          <input className="field !min-h-10" maxLength={200} value={l.label} placeholder={t('work.linePh')} aria-label={t('work.lineLabel')} onChange={(e) => set(i, 'label', e.target.value)} />
          <input className="field !min-h-10 text-end" inputMode="decimal" value={l.price} placeholder="0" aria-label={t('work.linePrice')} onChange={(e) => set(i, 'price', e.target.value)} />
          <button type="button" className="icon-btn !w-10 !h-10" aria-label={t('work.removeLine')} title={t('work.removeLine')} disabled={lines.length === 1} onClick={() => setLines((xs) => xs.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="btn btn-ghost btn-sm" disabled={lines.length >= 20} onClick={() => setLines((xs) => [...xs, { label: '', price: '' }])}><Icon name="plus" size={14} />{t('work.addLine')}</button>
        <p className="text-sm"><span className="text-stone">{t('common.total')} :</span> <span className="font-serif text-xl ms-1">{formatMoney(total, locale)}</span></p>
      </div>
      {msg && <p className="text-sm text-danger" role="alert">{msg}</p>}
      <button className="btn btn-primary btn-sm" disabled={!filled.length || pending}>{pending ? t('common.saving') : t('edit.save')}</button>
    </form>
  );
}
