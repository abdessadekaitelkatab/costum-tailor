'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Locale } from '@ct/shared';
import { Icon } from './lux-icons';
import { Toaster } from './lux-ui';
import { startNavProgress } from './nav-progress';
import { DEVICE_SCOPE, DraftScope, useDrafts } from '@/lib/drafts';
import { DraftsLine } from './drafts';
import { REMINDER_COUNT, ReminderSettings } from './reminder-agent';

export interface ShellNavItem { href: string; label: string; icon: string; exact?: boolean; badge?: number; accent?: boolean }
export interface ShellAlert { href: string; title: string; meta: string; tone?: 'danger' | 'fitting' | 'due' }
interface Labels { search: string; searchPh: string; alerts: string; noAlerts: string; seeAll: string; signOut: string; menu: string; close: string; site: string; account: string; tagline1: string; tagline2: string; section: string }

/** Staff platform frame: dark sidebar with the house crest, glass top bar (search, alerts, language, profile). */
export function StaffShell({ locale, userId, nav: items, user, alerts, alertsHref, labels, signOut, children, searchAction }: {
  locale: Locale; userId: string; nav: ShellNavItem[]; user: { name: string; role: string; initials: string };
  alerts: ShellAlert[]; alertsHref: string; labels: Labels; signOut: (fd: FormData) => Promise<void>; children: React.ReactNode; searchAction: string;
}) {
  const path = usePathname() ?? '';
  // drafts are on the device, so their number is only known here
  const drafts = useDrafts(userId, DEVICE_SCOPE)?.length ?? 0;
  const nav = items.map((i) => (i.href.endsWith('/drafts') ? { ...i, badge: drafts } : i));
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => { document.body.style.overflow = open ? 'hidden' : ''; return () => { document.body.style.overflow = ''; }; }, [open]);
  const active = (i: ShellNavItem) => (i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`));

  const side = (
    <div className="staff-side relative flex flex-col h-full text-ivory overflow-hidden">
      <Link href={nav[0]?.href ?? `/${locale}`} className="relative z-10 block px-8 pt-7 pb-2 [@media(max-height:860px)]:pt-4" aria-label="COSTUM TAILOR">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo.webp" alt="COSTUM TAILOR" width={720} height={586} className="w-full max-w-[176px] [@media(max-height:860px)]:max-w-[118px] mx-auto h-auto drop-shadow-[0_6px_18px_rgb(182_154_106/.18)]" />
      </Link>
      <p className="relative z-10 text-center text-[10px] tracking-[0.34em] uppercase text-gold/80">{labels.section}</p>
      <span className="relative z-10 gold-rule mx-10 mt-5 mb-4 [@media(max-height:860px)]:mt-3 [@media(max-height:860px)]:mb-2" aria-hidden />
      <nav className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 space-y-1 text-[13.5px]" aria-label={labels.menu}>
        {nav.map((i) => (
          <Link key={i.href} href={i.href} aria-current={active(i) ? 'page' : undefined}
            className={`lux-nav ${active(i) ? 'is-active' : ''} ${i.accent && !active(i) ? '!text-gold-soft' : ''}`}>
            <Icon name={i.icon} size={19} className="shrink-0 opacity-90" />
            <span className="truncate">{i.label}</span>
            {(i.badge ?? 0) > 0 && <span className="ms-auto inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-gold text-ink text-[11px] font-semibold">{i.badge}</span>}
          </Link>
        ))}
      </nav>
      <div className="relative z-10 px-4 pb-6 pt-4 [@media(max-height:860px)]:pb-3 [@media(max-height:860px)]:pt-2">
        <form action={signOut}><input type="hidden" name="locale" value={locale} />
          <button className="lux-nav w-full !text-ivory/60 hover:!text-ivory"><Icon name="logout" size={19} /><span>{labels.signOut}</span></button></form>
        <div className="mt-6 ms-4 border-s border-gold/60 ps-4 [@media(max-height:860px)]:hidden text-[10.5px] tracking-[0.3em] uppercase text-gold-soft/80 leading-6">{labels.tagline1}<br />{labels.tagline2}</div>
      </div>
    </div>
  );

  // tablets (iPad portrait): a slim icon rail, so every page stays one tap away and the labelled menu opens from ☰
  const rail = (
    <div className="staff-side relative flex flex-col h-full text-ivory overflow-hidden items-center">
      <Link href={nav[0]?.href ?? `/${locale}`} className="relative z-10 block pt-4 pb-3" aria-label="COSTUM TAILOR">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo.webp" alt="" width={720} height={586} className="w-[58px] h-auto" />
      </Link>
      <span className="relative z-10 gold-rule w-8 mb-3" aria-hidden />
      <nav className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain w-full px-2.5 space-y-1" aria-label={labels.menu}>
        {nav.map((i) => (
          <Link key={i.href} href={i.href} title={i.label} aria-label={i.label} aria-current={active(i) ? 'page' : undefined}
            className={`relative flex h-11 w-full items-center justify-center rounded-[10px] transition ${active(i) ? 'bg-gold text-ink' : `${i.accent ? 'text-gold-soft' : 'text-ivory/75'} hover:bg-white/10 hover:text-ivory`}`}>
            <Icon name={i.icon} size={20} />
            {(i.badge ?? 0) > 0 && <span className="absolute top-1.5 end-2 w-2 h-2 rounded-full bg-gold ring-2 ring-ink" aria-hidden />}
          </Link>
        ))}
      </nav>
      <form action={signOut} className="relative z-10 pb-4 pt-2"><input type="hidden" name="locale" value={locale} />
        <button className="flex h-11 w-11 items-center justify-center rounded-[10px] text-ivory/60 hover:text-ivory hover:bg-white/10" title={labels.signOut} aria-label={labels.signOut}><Icon name="logout" size={19} /></button></form>
    </div>
  );

  return (
    <div className="min-h-dvh md:ps-[76px] lg:ps-[264px]">
      <Toaster />
      <aside className="hidden lg:block fixed inset-y-0 start-0 w-[264px] z-30">{side}</aside>
      <aside className="hidden md:block lg:hidden fixed inset-y-0 start-0 w-[76px] z-30">{rail}</aside>
      {open && (
        <div className="lg:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={labels.menu}>
          <button className="absolute inset-0 bg-ink/60 backdrop-blur-[2px]" aria-label={labels.close} onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 start-0 w-[min(300px,86vw)] shadow-2xl" style={{ animation: 'fade .3s ease both' }}>
            {side}
            <button onClick={() => setOpen(false)} className="absolute top-4 end-4 z-20 icon-btn text-ivory hover:!bg-white/10" aria-label={labels.close}><Icon name="close" /></button>
          </div>
        </div>
      )}
      <header className="staff-top sticky top-0 z-30 border-b border-line/80">
        <div className="flex items-center gap-2 sm:gap-4 h-[68px] px-4 sm:px-6 lg:px-10">
          <button className="lg:hidden icon-btn -ms-2" onClick={() => setOpen(true)} aria-label={labels.menu} aria-expanded={open}><Icon name="menu" size={22} /></button>
          <Link href={nav[0]?.href ?? '#'} className="lg:hidden font-serif text-lg tracking-[0.18em] whitespace-nowrap" dir="ltr">COSTUM <span className="text-gold-dark">TAILOR</span></Link>
          <SearchBox action={searchAction} label={labels.search} placeholder={labels.searchPh} />
          <div className="ms-auto flex items-center gap-1 sm:gap-2">
            <Alerts alerts={alerts} href={alertsHref} labels={labels} locale={locale} />
            <LangSwitch locale={locale} />
            <Profile user={user} locale={locale} labels={labels} signOut={signOut} />
          </div>
        </div>
      </header>
      <div className="px-4 sm:px-6 lg:px-10 pt-6 lg:pt-8 pb-20 max-w-[1500px]"><DraftScope.Provider value={userId}><DraftsLine locale={locale} count={drafts} />{children}</DraftScope.Provider></div>
    </div>
  );
}

function SearchBox({ action, label, placeholder }: { action: string; label: string; placeholder: string }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); } };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);
  return (
    <form role="search" className="search-pill hidden md:flex flex-1 min-w-0 max-w-[420px]" onSubmit={(e) => { e.preventDefault(); const q = ref.current?.value.trim(); if (q) { startNavProgress(); router.push(`${action}?q=${encodeURIComponent(q)}`); } }}>
      <Icon name="search" size={18} className="text-stone shrink-0" />
      <input ref={ref} name="q" type="search" placeholder={placeholder} aria-label={label} className="bg-transparent outline-none flex-1 min-w-0 text-sm placeholder:text-stone/80" />
      <kbd className="hidden lg:inline text-[11px] text-stone/80 font-sans">⌘ K</kbd>
    </form>
  );
}

function useOutside(close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', on); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', on); document.removeEventListener('keydown', key); };
  }, [close]);
  return ref;
}

const DOT = { danger: 'bg-danger', fitting: 'bg-fit', due: 'bg-due' } as const;
function Alerts({ alerts, href, labels, locale }: { alerts: ShellAlert[]; href: string; labels: Labels; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(() => setOpen(false));
  const [unseen, setUnseen] = useState(0);
  useEffect(() => {
    const on = (e: Event) => setUnseen((e as CustomEvent<number>).detail);
    window.addEventListener(REMINDER_COUNT, on);
    return () => window.removeEventListener(REMINDER_COUNT, on);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label={labels.alerts} aria-expanded={open}>
        <Icon name="bell" size={21} />
        {unseen > 0 ? <span className="num absolute top-0 -end-0.5 inline-flex min-w-[18px] h-[18px] px-1 items-center justify-center rounded-full bg-due text-white text-[10.5px] font-semibold ring-2 ring-ivory">{unseen > 99 ? '99+' : unseen}</span>
          : alerts.length > 0 && <span className="absolute top-2 end-2.5 w-2 h-2 rounded-full bg-[#C0533F] ring-2 ring-ivory" />}
      </button>
      {open && (
        <div className="fixed inset-x-4 top-[70px] sm:absolute sm:inset-x-auto sm:top-auto sm:end-0 sm:mt-2 sm:w-[340px] card !shadow-[0_30px_60px_-30px_rgb(0_0_0/.45)] overflow-hidden" style={{ animation: 'toast-in .2s ease both' }}>
          <p className="px-5 pt-4 pb-3 eyebrow border-b border-line">{labels.alerts}</p>
          {alerts.length === 0 ? <p className="px-5 py-6 text-sm text-stone">{labels.noAlerts}</p> : (
            <ul className="max-h-[320px] overflow-y-auto">{alerts.map((a, i) => (
              <li key={`${a.href}-${i}`}><Link href={a.href} onClick={() => setOpen(false)} className="flex gap-3 px-5 py-3 hover:bg-[#FBF7F0] border-b border-line/60">
                <span className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${a.tone ? DOT[a.tone] : 'bg-gold'}`} /><span className="min-w-0"><span className="block text-sm font-medium truncate">{a.title}</span><span className="block text-xs text-stone truncate">{a.meta}</span></span></Link></li>
            ))}</ul>
          )}
          <Link href={href} onClick={() => setOpen(false)} className="flex items-center justify-center gap-2 px-5 py-3 text-xs uppercase tracking-[0.14em] text-gold-dark hover:bg-[#FBF7F0]">{labels.seeAll}<Icon name="arrow" size={14} /></Link>
          <ReminderSettings locale={locale} />
        </div>
      )}
    </div>
  );
}

function LangSwitch({ locale }: { locale: Locale }) {
  const path = usePathname() ?? `/${locale}`;
  const rest = path.split('/').slice(2).join('/');
  const names: Record<Locale, string> = { fr: 'FR', en: 'EN', ar: 'AR', de: 'DE' };
  return (
    <div className="hidden xl:flex items-center rounded-full bg-[#EFE8DC] p-0.5 text-[11px] font-medium" role="navigation" aria-label="Language">
      {(['fr', 'en', 'de', 'ar'] as Locale[]).map((l) => (
        <Link key={l} href={`/${l}/${rest}`} hrefLang={l} aria-current={l === locale ? 'true' : undefined}
          className={`px-2.5 py-1 rounded-full transition ${l === locale ? 'bg-ink text-ivory' : 'text-stone hover:text-ink'}`}>{names[l]}</Link>
      ))}
    </div>
  );
}

function Profile({ user, locale, labels, signOut }: { user: { name: string; role: string; initials: string }; locale: Locale; labels: Labels; signOut: (fd: FormData) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(() => setOpen(false));
  const path = usePathname() ?? `/${locale}`;
  const rest = path.split('/').slice(2).join('/');
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-2.5 rounded-full ps-1 pe-2 sm:pe-3 py-1 hover:bg-[#EFE8DC] transition">
        <span className="inline-flex w-9 h-9 rounded-full bg-ink text-gold-soft items-center justify-center font-serif text-[15px] ring-2 ring-gold/40">{user.initials}</span>
        <span className="hidden xl:block text-start leading-tight"><span className="block text-[13px] font-medium max-w-[140px] truncate">{user.name}</span><span className="block text-[11px] text-stone">{user.role}</span></span>
        <Icon name="down" size={16} className="hidden xl:block text-stone" />
      </button>
      {open && (
        <div className="absolute end-0 mt-2 w-60 card !shadow-[0_30px_60px_-30px_rgb(0_0_0/.45)] overflow-hidden text-sm" style={{ animation: 'toast-in .2s ease both' }}>
          <div className="px-5 py-4 border-b border-line"><p className="font-medium truncate">{user.name}</p><p className="text-xs text-stone">{user.role}</p></div>
          <div className="xl:hidden flex gap-1 px-4 py-3 border-b border-line">{(['fr', 'en', 'de', 'ar'] as Locale[]).map((l) => <Link key={l} href={`/${l}/${rest}`} className={`chip !h-7 ${l === locale ? 'is-on' : ''}`}>{l.toUpperCase()}</Link>)}</div>
          <Link href={`/${locale}/account`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-[#FBF7F0]"><Icon name="team" size={17} />{labels.account}</Link>
          <form action={signOut}><input type="hidden" name="locale" value={locale} /><button className="w-full flex items-center gap-3 px-5 py-2.5 hover:bg-[#FBF7F0] text-danger"><Icon name="logout" size={17} />{labels.signOut}</button></form>
        </div>
      )}
    </div>
  );
}
