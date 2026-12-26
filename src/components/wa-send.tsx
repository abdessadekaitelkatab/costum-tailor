'use client';
import { useState } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { logReminder } from '@/lib/actions/reminders';

/** WhatsApp click-to-send: opens the pre-filled message and notes the reminder as sent. */
export function WaSend({ locale, href, customerId, orderId, kind, sentLabel }: { locale: Locale; href: string; customerId: string; orderId?: string | null; kind: string; sentLabel?: string | null }) {
  const t = makeT(locale);
  const [done, setDone] = useState(false);
  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => { setDone(true); void logReminder({ locale, customerId, orderId: orderId ?? null, kind }); }}
        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${done || sentLabel ? 'bg-[#25D366]/15 text-ink' : 'bg-[#25D366] text-ink hover:brightness-95'}`}>
        {t('remind.send')} →
      </a>
      {(done || sentLabel) && <span className="text-[11px] text-ok">{done ? t('remind.sent', { date: '' }).trim() : sentLabel}</span>}
    </span>
  );
}
