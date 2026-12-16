'use client';
import { useState } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { sendReceiptToClient, type SendReceiptResult } from '@/lib/actions/send-receipt';

/** "Send the receipt by e-mail": sent by the server with the PDF attached when e-mail sending is set up; otherwise the
 *  staff's own e-mail app opens pre-filled, so they only press Send. WhatsApp has its own button (ReceiptShare). */
export function SendToClient({ locale, orderId, dark = false }: { locale: Locale; orderId: string; dark?: boolean }) {
  const t = makeT(locale);
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<SendReceiptResult | null>(null);
  async function go() {
    setBusy(true);
    const res = await sendReceiptToClient(locale, orderId);
    setR(res); setBusy(false);
    if (res.error) return;
    if ((res.email === 'manual' || res.email === 'failed') && res.to) {
      const a = document.createElement('a');
      a.href = `mailto:${encodeURIComponent(res.to)}?subject=${encodeURIComponent(res.subject)}&body=${encodeURIComponent(res.body)}`;
      document.body.appendChild(a); a.click(); a.remove();
    }
  }
  const tone = dark ? 'text-ivory/80' : 'text-stone';
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={go} disabled={busy} className={dark ? 'btn btn-sm bg-transparent text-ivory border border-ivory/40 hover:border-gold self-start' : 'btn btn-ghost btn-sm self-start'}>{busy ? '…' : t('files.email')}</button>
      {r && <span className={`text-xs max-w-sm ${r.error ? 'text-danger' : tone}`} role="status">
        {r.error ?? (r.email === 'sent' ? t('shop.sentMailAuto', { to: r.to ?? '' }) : r.email === 'none' ? t('shop.noEmail') : t('shop.sentMailOpened', { to: r.to ?? '' }))}
      </span>}
    </span>
  );
}
