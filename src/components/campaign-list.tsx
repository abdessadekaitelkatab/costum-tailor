'use client';
import { useEffect, useState } from 'react';
import { formatDate, formatMoney, makeT, type Locale } from '@ct/shared';
import { WaSend } from './wa-send';

export interface CampaignItem { id: string; name: string; wa: string | null; meta: string; orders: number; spent: number; last: string | null; tier: string; sent: string | null }

/** Campaign: the team writes one message, then opens it in WhatsApp client by client (no bulk sending). */
export function CampaignList({ locale, rows }: { locale: Locale; rows: CampaignItem[] }) {
  const t = makeT(locale);
  const [msg, setMsg] = useState('');
  // keep the draft while the team changes filters
  useEffect(() => { setMsg(localStorage.getItem('ct-campaign') ?? ''); }, []);
  useEffect(() => { localStorage.setItem('ct-campaign', msg); }, [msg]);
  const first = (n: string) => n.split(' ')[0] ?? n;
  return (
    <div className="space-y-5">
      <div className="card p-5">
        <label className="label" htmlFor="cmsg">{t('remind.message')}</label>
        <textarea id="cmsg" value={msg} onChange={(e) => setMsg(e.target.value.slice(0, 700))} placeholder={t('remind.messagePh')} className="field min-h-28" />
        <p className="text-xs text-stone mt-2">{t('remind.messageHint')} · {msg.length}/700</p>
      </div>
      <p className="text-sm text-stone">{t('remind.recipients', { n: rows.length })} · {t('remind.consentOnly')}</p>
      {rows.length === 0 ? <p className="text-stone text-sm">{t('remind.none')}</p> : (
        <ul className="card divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <div className="min-w-0">
                <a href={`/${locale}/admin/customers/${r.id}`} className="font-medium link-u">{r.name}</a>
                <span className="ms-2 rounded-full border border-line px-2 py-0.5 text-[11px] text-stone">{t(`loyal.${r.tier as 'new'}`)}</span>
                <p className="text-xs text-stone mt-0.5">{[r.meta, `${r.orders} ${t('remind.orders').toLowerCase()} · ${formatMoney(r.spent, locale)}`, r.last ? `${t('remind.lastOrder')} : ${formatDate(r.last, locale)}` : ''].filter(Boolean).join(' · ')}</p>
              </div>
              {r.wa ? (msg.trim() ? <WaSend locale={locale} href={`https://wa.me/${r.wa}?text=${encodeURIComponent(msg.replaceAll('{name}', first(r.name)))}`} customerId={r.id} kind="campaign" sentLabel={r.sent} />
                : <span className="text-xs text-stone">{t('remind.message')} ↑</span>)
                : <span className="text-xs text-stone">{t('remind.noPhone')}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
