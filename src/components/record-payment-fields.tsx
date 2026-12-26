'use client';
import { useState } from 'react';
import type { FxRates, Locale } from '@ct/shared';
import { emptyPay, PayAmount } from './pay-amount';

/** Amount + currency of the "record a payment" form (plain form fields: amount, currency, rate). */
export function PaymentAmountFields({ locale, rates, label }: { locale: Locale; rates: FxRates; label: string }) {
  const [v, set] = useState(emptyPay);
  return <PayAmount id="pay-amount" locale={locale} rates={rates} value={v} onChange={set} names required placeholder={label} />;
}
