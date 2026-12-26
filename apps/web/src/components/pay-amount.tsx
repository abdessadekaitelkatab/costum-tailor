'use client';
import { formatForeign, formatMoney, makeT, PAY_CURRENCIES, toMad, typedAmount, validRate, type FxRates, type Locale, type PayCurrency } from '@ct/shared';

export interface PayValue { amount: string; currency: PayCurrency; rate: string }
export const emptyPay: PayValue = { amount: '', currency: 'MAD', rate: '' };
const SIGN = { MAD: 'DH', EUR: '€', USD: '$' } as const;
const clean = (x: string) => x.replace(/[^\d.,]/g, '');

/** What the server actions receive: the amount in its own currency, and the rate when it is not in dirhams. */
export const payInput = (p: PayValue) => ({ amount: typedAmount(p.amount), currency: p.currency, rate: p.currency === 'MAD' ? null : typedAmount(p.rate) });
/** Worth in dirhams (0 while the rate is missing). */
export const payMad = (p: PayValue, room?: number) => toMad(typedAmount(p.amount), p.currency, typedAmount(p.rate), room);
/** An amount in euro or dollar needs a usable rate before it can be saved. */
export const payIncomplete = (p: PayValue) => p.currency !== 'MAD' && typedAmount(p.amount) > 0 && !validRate(typedAmount(p.rate));

/** Amount received with its currency (DH, € or $). Euro and dollar ask for the rate, pre-filled from Réglages, and show the value in dirhams. */
export function PayAmount({ id, locale, value, onChange, rates, room, names, label, placeholder = '0', required, autoFocus }: {
  id: string; locale: Locale; value: PayValue; onChange: (v: PayValue) => void; rates: FxRates; /** balance due, in MAD */ room?: number;
  /** field names, for a plain form */ names?: boolean; label?: string; placeholder?: string; required?: boolean; autoFocus?: boolean;
}) {
  const t = makeT(locale);
  const foreign = value.currency !== 'MAD';
  const mad = payMad(value, room);
  const pick = (currency: PayCurrency) => onChange({ ...value, currency, rate: currency === 'MAD' ? '' : String(rates[currency] ?? '') });
  return (
    <div className="min-w-0">
      {label && <label className="label" htmlFor={id}>{label}</label>}
      <div className="flex gap-2">
        <input id={id} name={names ? 'amount' : undefined} className="field min-w-0 flex-1" inputMode="decimal" autoComplete="off" required={required} autoFocus={autoFocus}
          value={value.amount} placeholder={placeholder} aria-label={label ? undefined : placeholder} onChange={(e) => onChange({ ...value, amount: clean(e.target.value) })} />
        <select name={names ? 'currency' : undefined} className="field !w-[5.25rem] shrink-0" aria-label={t('fx.label')} value={value.currency} onChange={(e) => pick(e.target.value as PayCurrency)}>
          {PAY_CURRENCIES.map((c) => <option key={c} value={c}>{SIGN[c]}</option>)}
        </select>
      </div>
      {foreign && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <label className="inline-flex items-center gap-2 whitespace-nowrap" dir="ltr">1 {SIGN[value.currency]} =
            <input name={names ? 'rate' : undefined} className="field !w-24 !min-h-10" inputMode="decimal" autoComplete="off" required={typedAmount(value.amount) > 0} placeholder={t('fx.ratePh')}
              aria-label={t('fx.rate', { cur: SIGN[value.currency] })} value={value.rate} onChange={(e) => onChange({ ...value, rate: clean(e.target.value) })} /> DH</label>
          <span className={payIncomplete(value) ? 'text-danger' : 'text-stone'} role="status">
            {payIncomplete(value) ? t('fx.needRate') : mad > 0 ? t('fx.worth', { amount: formatMoney(mad, locale) }) : ''}</span>
        </div>
      )}
    </div>
  );
}

/** "200 € × 10,7", shown under the dirham value of a payment received in euro or dollar. */
export function Received({ p }: { p: { received_currency?: string | null; received_amount?: number | string | null; fx_rate?: number | string | null } }) {
  if (!p.received_currency || p.received_amount == null) return null;
  return <span className="block text-xs text-stone tabular-nums"><bdi dir="ltr">{formatForeign(p.received_amount, p.received_currency)}{p.fx_rate ? ` × ${String(Number(p.fx_rate)).replace('.', ',')}` : ''}</bdi></span>;
}
