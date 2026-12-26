'use client';
import { useEffect, useRef, useState } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { ReceiptShare } from './receipt-share';

/** Opens once, right after an order is saved: send the deposit receipt (PDF) to the number the client gave.
 *  Closing it leaves the same buttons in the banner underneath, so nothing is lost with "Later". */
export function ReceiptAfterOrder({ locale, orderId, order, name, fullName, phone, fileName, wa, waAuto, version, paid, balance }: {
  locale: Locale; orderId: string; order: string; name: string; fullName: string; phone: string | null; fileName: string; wa: string | null; waAuto: boolean; version: string;
  /** formatted amounts; null when this staff member may not see them, or no advance was taken */ paid: string | null; balance: string | null;
}) {
  const t = makeT(locale);
  const ref = useRef<HTMLDialogElement>(null);
  const [sent, setSent] = useState(false);
  const key = `ct-receipt-asked-${orderId}`;
  useEffect(() => {
    // a reload or the back button must not ask again
    try { if (sessionStorage.getItem(key)) return; } catch { /* storage off: just ask */ }
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, [key]);
  const close = () => ref.current?.close();
  const closed = () => { try { sessionStorage.setItem(key, '1'); } catch { /* storage off */ } };
  return (
    <dialog ref={ref} onClose={closed} onClick={(e) => { if (e.target === ref.current) close(); }} aria-labelledby="receipt-ask"
      className="m-auto w-[min(460px,calc(100vw-2rem))] rounded-[14px] p-0 bg-[#FFFEFC] text-ink shadow-[0_40px_80px_-30px_rgb(0_0_0/.6)] backdrop:bg-ink/55">
      <div className="p-6 sm:p-7">
        <p className="eyebrow">{t('shop.orderSaved')} · <span dir="ltr" className="whitespace-nowrap">{order}</span></p>
        <h2 id="receipt-ask" className="font-serif text-[1.7rem] leading-tight mt-2">{t(paid ? 'files.askAdvance' : 'files.askReceipt')}</h2>
        <dl className="mt-5 text-sm divide-y divide-beige border-y border-beige">
          <div className="flex justify-between gap-4 py-2.5"><dt className="text-stone">{t('files.askClient')}</dt><dd className="text-end">{fullName}</dd></div>
          <div className="flex justify-between gap-4 py-2.5"><dt className="text-stone">WhatsApp</dt><dd className="num" dir="ltr">{wa ? `+${wa}` : phone || '—'}</dd></div>
          {paid && <div className="flex justify-between gap-4 py-2.5"><dt className="text-stone">{t('files.askPaid')}</dt><dd className="num">{paid}</dd></div>}
          {paid && balance && <div className="flex justify-between gap-4 py-2.5"><dt className="text-stone">{t('files.askBalance')}</dt><dd className="num">{balance}</dd></div>}
        </dl>
        {!wa && <p className="text-sm text-danger mt-4">{t('files.askNoPhone')}</p>}
        <div className="flex flex-wrap items-start justify-between gap-3 mt-6">
          <ReceiptShare locale={locale} orderId={orderId} order={order} name={name} fileName={fileName} wa={wa} waAuto={waAuto} version={version} onSent={() => setSent(true)} />
          <button type="button" onClick={close} className="btn btn-ghost btn-sm">{t(sent ? 'files.askDone' : 'files.askLater')}</button>
        </div>
      </div>
    </dialog>
  );
}
