'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { isAndroidApp, isElectron, nativeShare } from '@/lib/app-shell';
import { sendReceiptWhatsApp } from '@/lib/actions/send-receipt';

type ShareNav = Navigator & { canShare?: (d: ShareData) => boolean };

/**
 * "Send the receipt (PDF)" on WhatsApp: the client gets the PDF itself, never a link (person, 2026-12-16).
 *  1. WhatsApp Business API set up on the server: sent automatically, PDF attached to the message.
 *  2. Android app: Android's share sheet with the file (WhatsApp → the client).
 *  3. iPad / iPhone / Android browsers / Mac Safari: the system share sheet with the file.
 *  4. Elsewhere (Mac app, desktop browsers): the PDF is saved to Downloads and the client's WhatsApp chat opens,
 *     ready for the file to be dropped in. A wa.me link can carry text only, never a file.
 * The PDF is prepared as soon as the panel shows, so the share sheet opens straight from the tap (Safari refuses it
 * when the tap is too long ago).
 */
export function ReceiptShare({ locale, orderId, order, name, fileName, wa, waAuto = false, version = '', dark = false, onSent }: {
  locale: Locale; orderId: string; order: string; name: string; fileName?: string; wa: string | null; waAuto?: boolean; version?: string; dark?: boolean; onSent?: () => void;
}) {
  const t = makeT(locale);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<ReactNode>(null);
  const ready = useRef<File | null>(null);
  const loc = locale === 'en' || locale === 'de' ? locale : 'fr';
  const text = t('shop.waPdfMsg', { name, order });
  const chat = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(text)}` : null;

  const load = useCallback(async () => {
    const res = await fetch(`/api/orders/${orderId}/receipt?locale=${loc}&dl=1`, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const file = new File([await res.blob()], fileName ?? `Recu-${order}.pdf`, { type: 'application/pdf' });
    ready.current = file;
    return file;
  }, [orderId, loc, order, fileName]);

  // prepare the PDF in the background (again whenever the order changes: payments, pieces, dates)
  useEffect(() => {
    ready.current = null;
    const id = setTimeout(() => { load().catch(() => {}); }, 500);
    return () => clearTimeout(id);
  }, [load, version]);

  const sharedNote = (
    <>{t('files.shared')}{chat && <> <a href={chat} target="_blank" rel="noopener noreferrer" className="underline">{t('files.openChat')}</a></>}</>
  );
  const canShareFile = (f: File) => !isElectron() && Boolean((navigator as ShareNav).canShare?.({ files: [f] }));

  function share(f: File) {
    navigator.share({ files: [f], title: `COSTUM TAILOR ${order}`, text })
      .then(() => { setNote(sharedNote); onSent?.(); })
      .catch((e: DOMException) => {
        if (e?.name === 'AbortError') return;
        if (e?.name === 'NotAllowedError') { setNote(t('files.tapAgain')); return; }
        save(f);
      });
  }

  function save(f: File) {
    // older Android app (no share bridge, no blob downloads): open the PDF outside, in Chrome, where it can be shared
    if (isAndroidApp()) {
      fetch('/api/file-link', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ href: `/api/orders/${orderId}/receipt?locale=${loc}` }) })
        .then((r) => r.json()).then((j: { url?: string }) => { if (j.url) location.href = j.url; else setNote(t('shop.pdfError')); })
        .catch(() => setNote(t('shop.pdfError')));
      return;
    }
    const url = URL.createObjectURL(f);
    const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    if (chat) window.open(chat, '_blank', 'noopener');
    setNote(t(chat ? 'shop.pdfSavedWa' : 'shop.pdfSaved'));
    onSent?.();
  }

  async function go() {
    setNote(null);
    if (waAuto) {
      setBusy(true);
      const r = await sendReceiptWhatsApp(locale, orderId).catch(() => ({ sent: false }));
      setBusy(false);
      if (r.sent) { setNote(t('files.waAuto')); onSent?.(); return; }
    }
    const native = nativeShare();
    // file already prepared: open the share sheet right inside the tap
    if (!native && ready.current && canShareFile(ready.current)) { share(ready.current); return; }
    setBusy(true);
    try {
      const f = ready.current ?? await load();
      if (native) { await native(f, text); setNote(sharedNote); onSent?.(); return; }
      if (canShareFile(f)) { share(f); return; }
      save(f);
    } catch { setNote(t('shop.pdfError')); }
    finally { setBusy(false); }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={go} disabled={busy} className="btn btn-sm bg-[#25D366] text-ink border border-[#25D366] self-start">{busy ? '…' : t('files.sendPdf')}</button>
      {note && <span className={`text-xs max-w-xs ${dark ? 'text-ivory/80' : 'text-stone'}`} role="status">{note}</span>}
    </span>
  );
}
