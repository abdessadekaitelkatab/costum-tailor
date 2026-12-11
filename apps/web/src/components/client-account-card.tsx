'use client';
import { useState } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { createClientAccount, type ClientAccountResult } from '@/lib/actions/client-account';

/** After an in-shop order: open the client's online account and hand them email, link and password on WhatsApp. */
export function ClientAccountCard({ locale, orderId, wa, name, order, receiptUrl, loginUrl, hasEmail }: { locale: Locale; orderId: string; wa: string | null; name: string; order: string; receiptUrl: string; loginUrl: string; hasEmail: boolean }) {
  const t = makeT(locale);
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<ClientAccountResult | null>(null);
  async function go() { setBusy(true); setR(await createClientAccount(locale, orderId)); setBusy(false); }
  const msg = r?.status === 'created'
    ? t('shop.waAccountMsg', { name, order, link: loginUrl, email: r.email ?? '', password: r.password ?? '', receipt: receiptUrl }) + (r.confirm ? `\n${t('shop.waAccountConfirm')}` : '')
    : r?.status === 'exists' ? t('shop.waAccountExistsMsg', { name, order, link: loginUrl, email: r.email ?? '', receipt: receiptUrl }) : '';
  return (
    <div className="bg-white/5 border border-ivory/20 p-4 mt-4 text-sm">
      <p className="font-medium">{t('shop.accountTitle')}</p>
      {!hasEmail ? <p className="text-ivory/70 mt-1">{t('shop.accountNeedsEmail')}</p> : !r ? (
        <>
          <p className="text-ivory/70 mt-1">{t('shop.accountLead')}</p>
          <button type="button" className="btn btn-sm bg-ivory text-ink border border-ivory mt-3" disabled={busy} onClick={go}>{busy ? t('common.saving') : t('shop.accountCreate')}</button>
        </>
      ) : r.error ? <p className="text-[#F2B8B5] mt-2" role="alert">{r.error}</p> : (
        <div className="mt-2 space-y-1" role="status">
          <p>{r.status === 'created' ? t('shop.accountCreated') : t('shop.accountExists')}</p>
          <p className="text-ivory/70" dir="ltr">{r.email}{r.password && <> · <span className="font-mono text-ivory">{r.password}</span></>}</p>
          {r.confirm && <p className="text-ivory/70 text-xs">{t('shop.accountConfirmNote')}</p>}
          {r.waSent && <p className="text-[#7BE0A0]">{t('shop.waAutoSent')}</p>}
          {wa ? <a className="btn btn-sm bg-[#25D366] text-ink border border-[#25D366] mt-2" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`}>{t('shop.accountSendWa')}</a>
            : <p className="text-ivory/70">{t('shop.waNoPhone')}</p>}
        </div>
      )}
    </div>
  );
}
