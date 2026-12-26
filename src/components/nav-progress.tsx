'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

const START = 'ct-nav-start';
/** Call right before a router.push() that follows a click, so the bar shows while the next page loads. */
export function startNavProgress() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(START));
}

/** Where a GET form goes: its action (or this page) with the form fields as the query. */
function formTarget(f: HTMLFormElement): URL {
  const url = new URL(f.getAttribute('action') ?? '', location.href);
  url.search = '';
  for (const [k, v] of new FormData(f)) url.searchParams.append(k, typeof v === 'string' ? v : v.name);
  return url;
}
const samePage = (url: URL) => url.pathname === location.pathname && url.search === location.search;

/** Thin gold bar at the top that starts the moment a link or filter is clicked and ends when the new page is shown,
 *  so every click answers at once even while the server prepares the page. */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [state, setState] = useState<'idle' | 'run' | 'done'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const start = () => {
      if (timer.current) clearTimeout(timer.current);
      setState('run');
      timer.current = setTimeout(() => setState('idle'), 12000); // never stays stuck
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented && !(e.target as Element)?.closest?.('[data-nav-chip]')) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
      if (samePage(url)) return; // same page or #anchor
      start();
    };
    // GET forms (filters, search). Seen before React handles them: Next's <Form> turns them into soft navigations.
    // Forms that run code (server actions, onSubmit) are POST or have no plain action, so they are left alone.
    const isGetForm = (f: HTMLFormElement) => (f.getAttribute('method') ?? 'get').toLowerCase() === 'get' && !f.target && !f.hasAttribute('data-no-progress');
    const onSubmitCapture = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      const act = f.getAttribute('action');
      if (act === null || act.startsWith('javascript:') || !isGetForm(f)) return;
      const url = formTarget(f);
      if (url.origin === location.origin && !samePage(url)) start();
    };
    // a plain GET form with no action reloads the page itself (only if no script stopped it)
    const onSubmit = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      if (!e.defaultPrevented && f.getAttribute('action') === null && isGetForm(f)) start();
    };
    window.addEventListener(START, start);
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmitCapture, true);
    document.addEventListener('submit', onSubmit);
    return () => {
      window.removeEventListener(START, start);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', onSubmitCapture, true);
      document.removeEventListener('submit', onSubmit);
    };
  }, []);

  // the new page is on screen: finish the bar
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    setState((s) => (s === 'run' ? 'done' : s));
    const t = setTimeout(() => setState((s) => (s === 'done' ? 'idle' : s)), 400);
    return () => clearTimeout(t);
  }, [pathname, search]);

  if (state === 'idle') return null;
  return (
    <div aria-hidden className="fixed inset-x-0 top-0 z-[100] h-[2px] pointer-events-none">
      <div className={`h-full bg-gold shadow-[0_0_8px_rgb(182_154_106/.8)] ${state === 'run' ? 'nav-progress-run' : 'nav-progress-done'}`} />
    </div>
  );
}
