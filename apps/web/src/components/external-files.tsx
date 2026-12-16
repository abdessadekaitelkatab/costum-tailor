'use client';
import { useEffect } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { inAppShell, isElectron } from '@/lib/app-shell';
import { toast } from '@/components/lux-ui';

// Files made by the platform: receipts, workshop sheets, labels, invoices, payslips, Excel exports.
const FILE = /^\/api\/(orders\/[0-9a-f-]{36}\/(receipt|sheet|labels)|invoices\/[0-9a-f-]{36}|payouts\/[0-9a-f-]{36}|receipt\/[0-9a-f]{64}|admin\/export)$/i;

/**
 * In the app shells (iPad/iPhone home-screen app, Android app, Mac app) a PDF used to open in the app's own screen,
 * with no way back (person, 2026-12-16: "kaytftah outside app better"). There, a click on a file link asks the
 * server for a short signed link to that file and goes to it: being another site, the shells open it outside
 * (Safari, Chrome, the Mac's browser). In a normal browser nothing changes (the links open in a new tab).
 */
export function ExternalFiles({ locale }: { locale: Locale }) {
  useEffect(() => {
    if (!inAppShell()) return;
    const t = makeT(locale);
    const electron = isElectron();
    let busy = false;
    async function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.hasAttribute('download')) return;
      let url: URL;
      try { url = new URL(a.href, location.href); } catch { return; }
      if (url.origin !== location.origin || !FILE.test(url.pathname)) return;
      // the Mac app already saves Excel files to Downloads (and shows them in Finder)
      if (electron && url.pathname === '/api/admin/export') return;
      e.preventDefault();
      if (busy) return;
      busy = true;
      toast(t('files.opening'));
      try {
        const res = await fetch('/api/file-link', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ href: url.pathname + url.search }) });
        const j = (await res.json().catch(() => null)) as { url?: string } | null;
        if (!res.ok || !j?.url) throw new Error(String(res.status));
        location.href = j.url;
      } catch {
        // could not make the outside link: open the file the old way, in its own window where the shell allows it
        if (!window.open(url.toString(), '_blank')) location.href = url.toString();
      } finally {
        setTimeout(() => { busy = false; }, 1200);
      }
    }
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [locale]);
  return null;
}
