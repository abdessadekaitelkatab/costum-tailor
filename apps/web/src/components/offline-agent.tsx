'use client';
/** Runs in the staff platform: installs the offline service worker, keeps the iPad's copy of the data fresh,
 *  sends the orders typed offline when the internet is back, and shows a small bar when there is no internet. */
import { useEffect, useState } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { CHANGED, listQueue } from '@/lib/offline/db';
import { isOnline, refreshSnapshot, syncQueue } from '@/lib/offline/sync';
import { toast } from './lux-ui';

const SHELL_EVERY = 30 * 60 * 1000;

export function OfflineAgent({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const [online, setOnline] = useState(true);
  const [waiting, setWaiting] = useState(0);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let stop = false;
    const count = async () => { const q = await listQueue(); if (!stop) setWaiting(q.filter((x) => x.state !== 'done').length); };
    const pushQueue = async () => {
      if (!isOnline() || !(await listQueue()).some((x) => x.state === 'pending' || x.state === 'syncing')) return;
      setSending(true);
      const r = await syncQueue();
      setSending(false);
      if (r.sent) toast(t('offline.sentN', { n: r.sent }));
      if (r.failed) toast(`${t('offline.failed')} · ${r.failed}`, 'error');
      if (r.auth) toast(t('offline.signInAgain'), 'error');
    };
    const goOnline = () => { setOnline(true); void pushQueue().then(() => refreshSnapshot()); };
    const goOffline = () => setOnline(false);
    setOnline(isOnline());
    void count();

    // the service worker keeps the app's files and the offline screen (refreshed at most every 30 minutes)
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(async () => {
        const reg = await navigator.serviceWorker.ready;
        const key = `ct-shell-at-${locale}`;
        if (isOnline() && Date.now() - Number(localStorage.getItem(key) ?? 0) > SHELL_EVERY) {
          reg.active?.postMessage({ type: 'refresh-shell', locale });
          localStorage.setItem(key, String(Date.now()));
        }
      }).catch(() => { /* not supported (private browsing): the app still works online */ });
    }
    void pushQueue().then(() => refreshSnapshot());
    const timer = setInterval(() => { void pushQueue().then(() => refreshSnapshot()); }, 5 * 60 * 1000);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener(CHANGED, count);
    return () => { stop = true; clearInterval(timer); window.removeEventListener('online', goOnline); window.removeEventListener('offline', goOffline); window.removeEventListener(CHANGED, count); };
  }, [locale]); // eslint-disable-line react-hooks/exhaustive-deps

  if (online && !waiting && !sending) return null;
  return (
    <div role="status" className="fixed z-50 bottom-3 inset-x-3 sm:inset-x-auto sm:end-4 sm:bottom-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] bg-ink text-ivory text-sm px-4 py-3 shadow-lg">
      <span className={`h-2 w-2 rounded-full ${online ? 'bg-gold' : 'bg-danger'}`} aria-hidden />
      <span>{!online ? t('offline.banner') : sending ? t('offline.sending') : t('offline.waiting', { n: waiting })}</span>
      {!online && waiting > 0 && <span className="text-ivory/60">· {t('offline.unsent', { n: waiting })}</span>}
      {/* a full page load: without internet the service worker answers it with the offline screen */}
      <a href={`/${locale}/offline`} className="underline underline-offset-4 decoration-gold">{t('offline.open')}</a>
    </div>
  );
}
