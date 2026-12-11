'use client';
import { useState } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { sendReceiptToClient, type SendReceiptResult } from '@/lib/actions/send-receipt';

/** "Send to the client": receipt by email + WhatsApp in one click. Whatever the server could not send by itself opens
 *  pre-filled in the shop's own WhatsApp / email app, so staff only press Send. */
export function SendToClient({ locale, orderId, wa, waText, dark = false }: { locale: Locale; orderId: string; wa: string | null; waText: string; dark?: boolean }) {
  const t = makeT(locale);
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<SendReceiptResult | null>(null);
  async function go() {
    setBusy(true);
    const res = await sendReceiptToClient(locale, orderId);
    setR(res); setBusy(false);
    if (res.error) return;
    if (!res.waSent && wa) window.open(`https://wa.me/${wa}?text=${encodeURIComponent(waText)}`, '_blank', 'noopener');
    if ((res.email === 'manual' || res.email === 'failed') && res.to) {
      const a = document.createElement('a');
      a.href = `mailto:${encodeURIComponent(res.to)}?subject=${encodeURIComponent(res.subject)}&body=${encodeURIComponent(res.body)}`;
      document.body.appendChild(a); a.click(); a.remove();
    }
  }
  const tone = dark ? 'text-ivory/80' : 'text-stone';
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={go} disabled={busy} className={dark ? 'btn btn-sm bg-ivory text-ink border border-ivory self-start' : 'btn btn-primary btn-sm self-start'}>{busy ? '…' : t('shop.sendToClient')}</button>
      {r && <span className={`text-xs max-w-sm ${r.error ? 'text-danger' : tone}`} role="status">
        {r.error ?? [
          r.waSent ? t('shop.sentWaAuto') : wa ? t('shop.sentWaOpened') : t('shop.waNoPhone'),
          r.email === 'sent' ? t('shop.sentMailAuto', { to: r.to ?? '' }) : r.email === 'none' ? t('shop.noEmail') : t('shop.sentMailOpened', { to: r.to ?? '' }),
        ].join(' ')}
      </span>}
    </span>
  );
}
