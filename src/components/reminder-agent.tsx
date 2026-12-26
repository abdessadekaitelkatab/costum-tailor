'use client';
/** Reminders of fittings and deadlines while the staff platform is open: a bell, the number on the bell icon,
 *  and one slim line above the page (never over it) that opens into the list.
 *  "Seen" and "already rung" are kept per device, so each iPad / computer rings once. */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { agendaReminders, formatDate, isAtelier, makeT, type AgendaEvent, type AgendaReminder, type Locale } from '@ct/shared';
import { chime, forgetOwedChime, unlockChime } from '@/lib/chime';
import { Icon } from './lux-icons';
import { toast } from './lux-ui';

const FETCH_EVERY = 2 * 60 * 1000, TICK_EVERY = 20 * 1000, KEEP = 7 * 864e5;
/** Window event carrying the number of unseen reminders, for the bell icon. */
export const REMINDER_COUNT = 'ct-reminder-count';
const STORE = 'ct-reminders', SOUND = 'ct-reminder-sound';
interface Mark { at: number; seen?: boolean }
type Marks = Record<string, Mark>;

function readMarks(): Marks {
  try {
    const all = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Marks;
    return Object.fromEntries(Object.entries(all).filter(([, m]) => Date.now() - m.at < KEEP));
  } catch { return {}; }
}
function writeMarks(m: Marks) { try { localStorage.setItem(STORE, JSON.stringify(m)); } catch { /* storage full or refused */ } }
const soundOn = () => { try { return localStorage.getItem(SOUND) !== 'off'; } catch { return true; } };

type T = ReturnType<typeof makeT>;
type StageKey = 'rappel.fitting_today';
const titleOf = (t: T, r: AgendaReminder) => t(`rappel.${r.event.kind}_${r.stage}` as StageKey, { n: r.minutes });
function metaOf(t: T, locale: Locale, e: AgendaEvent) {
  const day = formatDate(e.day, locale, { day: 'numeric', month: 'short' });
  // each part keeps its own direction, so an Arabic line stays in order
  return [e.order, day, e.time, isAtelier(e.atelier) ? t(`work.${e.atelier}`) : null].filter(Boolean).map((p) => `\u2068${p}\u2069`).join(' · ');
}

/** The device's own notification, for when the window is minimised or behind another one. */
async function deviceNotice(title: string, body: string, tag: string, url: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const o = { body, tag, icon: '/brand/app-192.png' };
  try {
    const n = new Notification(title, o);
    n.onclick = () => { window.focus(); window.location.assign(url); n.close(); };
  } catch {
    // Android and iPad only accept notifications sent through the service worker
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    await reg?.showNotification(title, { ...o, data: { url } }).catch(() => {});
  }
}

export function ReminderAgent({ locale, area }: { locale: Locale; area: 'admin' | 'workshop' }) {
  const t = makeT(locale);
  const [cards, setCards] = useState<AgendaReminder[]>([]);
  const [open, setOpen] = useState(false);
  const events = useRef<AgendaEvent[]>([]);
  useEffect(() => { window.dispatchEvent(new CustomEvent(REMINDER_COUNT, { detail: cards.length })); }, [cards.length]);

  const tick = useCallback(() => {
    const due = agendaReminders(events.current);
    const marks = readMarks();
    const fresh = due.filter((r) => !marks[r.key]);
    if (fresh.length) {
      for (const r of fresh) marks[r.key] = { at: Date.now() };
      writeMarks(marks);
      if (soundOn()) void chime();
      if (document.visibilityState === 'hidden' || !document.hasFocus()) {
        const r = fresh[0]!;
        const more = fresh.length > 1 ? ` (+${fresh.length - 1})` : '';
        void deviceNotice(`${titleOf(t, r)} · ${r.event.client ?? r.event.order ?? ''}${more}`, metaOf(t, locale, r.event), r.key, `/${locale}${r.event.href}`);
      }
    }
    setCards(due.filter((r) => !marks[r.key]?.seen));
  }, [locale]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let stop = false, last = 0;
    const load = async () => {
      last = Date.now();
      try {
        const r = await fetch(`/api/reminders?area=${area}`, { cache: 'no-store', credentials: 'same-origin' });
        if (stop) return;
        if (r.ok) events.current = ((await r.json()) as { events: AgendaEvent[] }).events;
        else if (r.status === 401 || r.status === 403) events.current = [];
      } catch { /* no internet: the dates already loaded keep ringing */ }
      if (!stop) tick();
    };
    const beat = () => { if (Date.now() - last >= FETCH_EVERY) void load(); else tick(); };
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - last > 15000) void load(); };
    const other = (e: StorageEvent) => { if (e.key === STORE) tick(); };   // seen in another tab
    void load();
    const timer = setInterval(beat, TICK_EVERY);
    const touch = ['pointerup', 'touchend', 'keydown'] as const;
    touch.forEach((x) => window.addEventListener(x, unlockChime, { passive: true }));
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    window.addEventListener('storage', other);
    return () => {
      stop = true; clearInterval(timer);
      touch.forEach((x) => window.removeEventListener(x, unlockChime));
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
      window.removeEventListener('storage', other);
    };
  }, [area, tick]);

  const seen = (keys: string[]) => {
    const marks = readMarks();
    for (const k of keys) marks[k] = { at: marks[k]?.at ?? Date.now(), seen: true };
    writeMarks(marks);
    setCards((x) => x.filter((r) => !keys.includes(r.key)));
  };

  const first = cards[0];
  if (!first) return null;
  const color = (r: AgendaReminder) => (r.event.kind === 'fitting' ? { edge: 'border-s-fit', text: 'text-fit', fill: 'bg-fit' } : { edge: 'border-s-due', text: 'text-due', fill: 'bg-due' });
  return (
    <section aria-label={t('rappel.title')} className={`card border-s-4 ${color(first).edge} mb-5 overflow-hidden`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2.5 min-h-12 ps-3.5 pe-3 text-start text-sm hover:bg-[#FBF7F0]">
        <Icon name="bell" size={17} className={`shrink-0 ${color(first).text}`} />
        <span role="status" className="min-w-0 flex-1 truncate"><span className={`font-medium ${color(first).text}`}>{titleOf(t, first)}</span> · <bdi>{first.event.client ?? first.event.order ?? '—'}</bdi></span>
        {cards.length > 1 && <span className={`num shrink-0 inline-flex min-w-6 h-6 px-1.5 items-center justify-center rounded-full text-white text-xs font-semibold ${color(first).fill}`}>{cards.length}</span>}
        <Icon name="down" size={16} className={`shrink-0 text-stone transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <ul className="max-h-[60dvh] overflow-y-auto border-t border-line divide-y divide-line">
            {cards.map((r) => (
              <li key={r.key} className="flex items-center">
                <Link href={`/${locale}${r.event.href}`} onClick={() => { setOpen(false); seen([r.key]); }} className="flex-1 min-w-0 flex gap-3 ps-4 py-3 hover:bg-[#FBF7F0]">
                  <span className={`mt-[7px] w-2 h-2 rounded-full shrink-0 ${color(r).fill}`} aria-hidden />
                  <span className="min-w-0">
                    <span className={`block text-xs font-medium ${color(r).text}`}>{titleOf(t, r)}</span>
                    <span className="block font-medium truncate">{r.event.client ?? r.event.order ?? '—'}</span>
                    <span className="block text-xs text-stone truncate">{metaOf(t, locale, r.event)}</span>
                  </span>
                </Link>
                <button type="button" onClick={() => seen([r.key])} className="shrink-0 mx-3 h-10 px-3.5 rounded-full border border-line bg-white text-xs hover:border-gold">{t('rappel.seen')}</button>
              </li>
            ))}
          </ul>
          {cards.length > 1 && <button type="button" onClick={() => { setOpen(false); seen(cards.map((r) => r.key)); }} className="block w-full h-11 border-t border-line text-xs text-gold-dark underline underline-offset-4 hover:bg-[#FBF7F0]">{t('rappel.allSeen')}</button>}
        </>
      )}
    </section>
  );
}

/** In the bell menu: sound on / off, a test, and the device's own notifications. */
export function ReminderSettings({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const [on, setOn] = useState(true);
  const [perm, setPerm] = useState<NotificationPermission | 'none'>('none');
  useEffect(() => { setOn(soundOn()); setPerm('Notification' in window ? Notification.permission : 'none'); }, []);
  const toggle = () => {
    const next = !on;
    setOn(next);
    try { localStorage.setItem(SOUND, next ? 'on' : 'off'); } catch { /* refused */ }
    if (!next) forgetOwedChime();
  };
  const test = async () => { if (!(await chime())) toast(t('rappel.noSound'), 'error'); };
  return (
    <div className="border-t border-line px-5 py-3 text-sm">
      <div className="flex items-center justify-between gap-3 min-h-10">
        <span id="ct-rem-sound">{t('rappel.sound')}</span>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="ct-rem-sound" onClick={toggle} className={`relative w-11 h-6 rounded-full transition shrink-0 ${on ? 'bg-ink' : 'bg-stone/40'}`}>
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${on ? 'start-[22px]' : 'start-0.5'}`} />
        </button>
      </div>
      <button type="button" onClick={test} className="block min-h-9 text-xs text-gold-dark underline underline-offset-4">{t('rappel.test')}</button>
      {perm === 'default' && <button type="button" onClick={async () => setPerm(await Notification.requestPermission())} className="block min-h-9 text-xs text-gold-dark underline underline-offset-4">{t('rappel.device')}</button>}
      {perm === 'granted' && <p className="text-xs text-stone py-1">{t('rappel.deviceOn')}</p>}
      {perm === 'denied' && <p className="text-xs text-stone py-1">{t('rappel.deviceNo')}</p>}
    </div>
  );
}
