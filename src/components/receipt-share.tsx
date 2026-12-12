'use client';
import { useState } from 'react';
import { makeT, type Locale } from '@ct/shared';

/**
 * Sends the receipt as a real PDF file. Where the system share sheet can take files (Safari, phones),
 * it opens it (WhatsApp included). Otherwise it saves the PDF (Downloads) and opens the client's
 * WhatsApp chat so staff can drop the file in. wa.me links cannot attach files themselves.
 */
export function ReceiptShare({ locale, orderId, order, name, wa, dark = false }: { locale: Locale; orderId: string; order: string; name: string; wa: string | null; dark?: boolean }) {
  const t = makeT(locale);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const loc = locale === 'en' || locale === 'de' ? locale : 'fr';
  const text = t('shop.waPdfMsg', { name, order });
  async function go() {
    setBusy(true); setNote(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/receipt?locale=${loc}&dl=1`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(String(res.status));
      const file = new File([await res.blob()], `recu-${order}.pdf`, { type: 'application/pdf' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try { await nav.share({ files: [file], title: `COSTUM TAILOR ${order}`, text }); return; }
        catch (e) { if ((e as DOMException)?.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      if (wa) window.open(`https://wa.me/${wa}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
      setNote(t(wa ? 'shop.pdfSavedWa' : 'shop.pdfSaved'));
    } catch { setNote(t('shop.pdfError')); }
    finally { setBusy(false); }
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={go} disabled={busy} className={dark ? 'btn btn-sm bg-[#25D366] text-ink border border-[#25D366] self-start' : 'btn btn-primary btn-sm self-start'}>{busy ? '…' : t('shop.sendPdf')}</button>
      {note && <span className={`text-xs max-w-xs ${dark ? 'text-ivory/80' : 'text-stone'}`} role="status">{note}</span>}
    </span>
  );
}
