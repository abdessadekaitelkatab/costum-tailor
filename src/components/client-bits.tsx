'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import type { Locale } from '@ct/shared';
import { useBag } from '@/lib/bag';

export function BagLink({ locale, label }: { locale: Locale; label: string }) {
  const items = useBag();
  const n = items.reduce((s, i) => s + i.quantity, 0);
  return (
    <Link href={`/${locale}/bag`} className="relative inline-flex items-center gap-2 link-u" aria-label={`${label} (${n})`}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>
      <span className="hidden sm:inline">{label}</span>
      {n > 0 && <span className="min-w-5 h-5 px-1 grid place-items-center bg-gold text-ink text-[11px] rounded-full">{n}</span>}
    </Link>
  );
}

export function LocaleSwitcher({ locale }: { locale: Locale }) {
  const path = usePathname() ?? `/${locale}`;
  const rest = path.split('/').slice(2).join('/');
  const names: Record<Locale, string> = { fr: 'FR', ar: 'ع', en: 'EN', de: 'DE' };
  return (
    <div className="flex items-center sm:gap-1 text-xs" role="navigation" aria-label="Language">
      {(['fr', 'ar', 'en', 'de'] as Locale[]).map((l) => (
        <Link key={l} href={`/${l}/${rest}`} hrefLang={l} className={`px-1 sm:px-1.5 py-1 ${l === locale ? 'text-gold' : 'opacity-70 hover:opacity-100'}`} aria-current={l === locale ? 'true' : undefined}>{names[l]}</Link>
      ))}
    </div>
  );
}

export function MobileMenu({ links, label, closeLabel }: { links: { href: string; label: string }[]; label: string; closeLabel: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setOpen(true)} className="p-2 -m-2" aria-label={label} aria-expanded={open}>
        <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.3" aria-hidden><path d="M3 7h18M3 12h18M3 17h18" /></svg>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-ink text-ivory p-6 flex flex-col fade-in" role="dialog" aria-modal="true">
          <button type="button" onClick={() => setOpen(false)} className="self-end p-2 text-sm uppercase tracking-widest" aria-label={closeLabel}>✕</button>
          <nav className="mt-10 flex flex-col gap-6">
            {links.map((l) => <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="h-display text-4xl">{l.label}</Link>)}
          </nav>
        </div>
      )}
    </div>
  );
}
