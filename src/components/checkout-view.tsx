'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Locale, PaymentMethodSetting } from '@ct/shared';
import { formatMoney, lt, makeT } from '@ct/shared';
import { bag } from '@/lib/bag';
import { placeOrderAction } from '@/lib/actions/orders';
import { useBagLines } from './bag-view';

interface Addr { id: string; label: string | null; recipient: string; line1: string; city: string; is_default: boolean }
export function CheckoutView({ locale, addresses, methods, depositPercent, deliveryFee, bank }: { locale: Locale; addresses: Addr[]; methods: PaymentMethodSetting[]; depositPercent: number; deliveryFee: number; bank: { iban?: string; bank?: string; holder?: string } | null }) {
  const t = makeT(locale);
  const router = useRouter();
  const { lines, total, ready, loading } = useBagLines(locale, true);
  const [delivery, setDelivery] = useState<'pickup' | 'delivery'>('pickup');
  const [addressId, setAddressId] = useState(addresses.find((a) => a.is_default)?.id ?? addresses[0]?.id ?? '');
  const enabled = methods.filter((m) => m.enabled);
  const [payment, setPayment] = useState(enabled[0]?.code ?? '');
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const grand = total + (delivery === 'delivery' ? deliveryFee : 0);

  async function place() {
    setBusy(true); setError(null);
    const r = await placeOrderAction({ locale, items: lines.map((l) => l.item), delivery, addressId: addressId || null, payment, notes });
    if (r.error) { setError(r.error); setBusy(false); return; }
    bag.clear();
    router.push(`/${locale}/checkout/confirmation?n=${encodeURIComponent(r.orderNumber!)}`);
  }
  if (!loading && !lines.length) return <p className="text-stone py-10">{t('bag.empty')}</p>;
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-10">
      <div className="space-y-10">
        <section>
          <h2 className="font-serif text-2xl mb-4">{t('checkout.delivery')}</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {(['pickup', 'delivery'] as const).map((d) => <label key={d} className={`border p-4 flex gap-3 items-center cursor-pointer ${delivery === d ? 'border-ink bg-white' : 'hairline'}`}><input type="radio" name="delivery" checked={delivery === d} onChange={() => setDelivery(d)} className="accent-[#111]" />{d === 'pickup' ? t('checkout.pickup') : t('checkout.deliveryHome')}</label>)}
          </div>
          {delivery === 'delivery' && (
            <div className="mt-4">
              {addresses.length ? <select className="field" value={addressId} onChange={(e) => setAddressId(e.target.value)} aria-label={t('checkout.address')}>{addresses.map((a) => <option key={a.id} value={a.id}>{a.label || a.recipient} · {a.line1}, {a.city}</option>)}</select> : null}
              <Link href={`/${locale}/account/addresses`} className="text-sm underline mt-2 inline-block">{t('checkout.addAddress')}</Link>
            </div>
          )}
        </section>
        <section>
          <h2 className="font-serif text-2xl mb-4">{t('checkout.payment')}</h2>
          <div className="space-y-3">
            {methods.map((m) => (
              <label key={m.code} className={`border p-4 flex gap-3 items-center ${!m.enabled ? 'opacity-50' : 'cursor-pointer'} ${payment === m.code ? 'border-ink bg-white' : 'hairline'}`}>
                <input type="radio" name="payment" disabled={!m.enabled} checked={payment === m.code} onChange={() => setPayment(m.code)} className="accent-[#111]" />
                <span className="flex-1">{lt(m.label, locale)}</span>
                {!m.enabled && m.online && <span className="badge">{t('checkout.onlineSoon')}</span>}
              </label>
            ))}
          </div>
          <p className="text-sm text-stone mt-3">{t('checkout.depositInfo', { percent: depositPercent })}</p>
          {payment === 'bank_transfer' && <div className="text-sm mt-3 card p-4"><p className="label">{t('checkout.bankInfo')}</p>{bank?.iban ? <p dir="ltr">{bank.holder} · {bank.bank}<br />{bank.iban}</p> : <p className="text-stone">{t('checkout.bankMissing')}</p>}</div>}
        </section>
        <section>
          <label className="font-serif text-2xl mb-4 block" htmlFor="notes">{t('checkout.notes')}</label>
          <textarea id="notes" className="field" rows={3} maxLength={2000} placeholder={t('checkout.notesPh')} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </section>
      </div>
      <aside className="lg:sticky lg:top-24 self-start card p-6">
        <h2 className="label">{t('checkout.review')}</h2>
        <ul className="divide-y hairline text-sm">{lines.map((l) => <li key={l.item.key} className="py-2 flex justify-between gap-3"><span>{l.product ? lt(l.product.name, locale) : '…'} ×{l.item.quantity}</span><span className="num">{l.quote ? formatMoney(l.quote.unit_price * l.item.quantity, locale) : '—'}</span></li>)}</ul>
        {delivery === 'delivery' && <div className="flex justify-between text-sm py-2 border-t hairline"><span>{t('checkout.fee')}</span><span className="num">{deliveryFee ? formatMoney(deliveryFee, locale) : t('checkout.free')}</span></div>}
        <div className="flex justify-between items-baseline border-t border-ink pt-3 mt-2"><span>{t('common.total')}</span><span className="font-serif text-3xl">{formatMoney(grand, locale)}</span></div>
        <div className="flex justify-between text-sm mt-2"><span>{t('checkout.deposit')}</span><span className="num">{formatMoney(Math.round(grand * depositPercent) / 100, locale)}</span></div>
        <label className="flex gap-2 text-xs mt-5 items-start"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5 accent-[#111]" /><span>{t('checkout.terms')} <Link href={`/${locale}/terms`} className="underline">{t('footer.terms')}</Link></span></label>
        {!ready && !loading && <p className="text-sm text-gold-dark mt-3"><Link href={`/${locale}/bag`} className="underline">{t('bag.needMeasurements')}</Link></p>}
        {error && <p className="text-sm text-danger mt-3" role="alert">{error}</p>}
        <button type="button" className="btn btn-primary w-full mt-5" disabled={!ready || !terms || busy || !payment || (delivery === 'delivery' && !addressId)} onClick={place}>{busy ? t('checkout.placing') : t('checkout.place')}</button>
      </aside>
    </div>
  );
}
