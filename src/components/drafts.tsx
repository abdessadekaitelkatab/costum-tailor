'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { formatDate, makeT, type Locale } from '@ct/shared';
import { DEVICE_SCOPE, removeDraft, useDrafts, useDraftScope, type Draft } from '@/lib/drafts';
import { Icon } from './lux-icons';

const when = (at: number, locale: Locale) => formatDate(new Date(at).toISOString(), locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });

/** Shown at the top of a form whose unfinished entry was just put back. */
export function DraftNotice({ locale, at, onDiscard }: { locale: Locale; at: number | null; onDiscard: () => void }) {
  const t = makeT(locale);
  if (at === null) return null;
  return (
    <div role="status" className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[10px] border border-gold/60 bg-gold/10 px-4 py-3 text-sm">
      <Icon name="edit" size={16} className="text-gold-dark shrink-0" />
      <span className="flex-1 min-w-[12rem]">{t('draft.restored', { when: when(at, locale) })}</span>
      <button type="button" className="link-u text-gold-dark" onClick={onDiscard}>{t('draft.startOver')}</button>
    </div>
  );
}

type Item = Draft & { scope: string };
function Rows({ locale, items, onOpen }: { locale: Locale; items: Item[]; onOpen?: (d: Draft) => void }) {
  const t = makeT(locale);
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <ul className="divide-y divide-line">
      {items.map((d) => {
        const key = `${d.scope}:${d.id}`;
        return (
          <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
            <span className="flex-1 min-w-[11rem]"><span className="block font-medium">{d.label}{d.detail ? ` · ${d.detail}` : ''}</span><span className="block text-xs text-stone">{when(d.at, locale)}</span></span>
            <span className="flex items-center gap-2">
              {asking === key ? <>
                <button type="button" className="btn btn-sm !bg-danger !text-ivory !border-danger" onClick={() => { setAsking(null); removeDraft(d.scope, d.id); }}>{t('draft.delete')}</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(null)}>{t('common.cancel')}</button>
              </> : <>
                <button type="button" className="btn btn-sm btn-ghost !text-danger" onClick={() => setAsking(key)}>{t('draft.delete')}</button>
                {onOpen ? <button type="button" className="btn btn-sm btn-primary" onClick={() => onOpen(d)}>{t('draft.resume')}</button>
                  : <Link className="btn btn-sm btn-primary" href={d.href}>{t('draft.resume')}</Link>}
              </>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Drafts of the offline screen, on that screen. */
export function DraftList({ locale, scope, onOpen }: { locale: Locale; scope: string; onOpen?: (d: Draft) => void }) {
  const t = makeT(locale);
  const items = useDrafts(scope);
  if (!items?.length) return null;
  return (
    <section className="card !shadow-none !border-gold/60 px-5 py-4 mb-6" aria-label={t('draft.title')}>
      <h2 className="label flex items-center gap-2 !mb-1"><Icon name="edit" size={15} className="text-gold-dark" />{t('draft.title')}</h2>
      <Rows locale={locale} items={items} onOpen={onOpen} />
    </section>
  );
}

/** The "Brouillons" page: every unfinished entry of this account on this device, and those of the offline screen. */
export function DraftsPage({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const items = useDrafts(useDraftScope() ?? '', DEVICE_SCOPE);
  return (
    <div className="max-w-4xl">
      <h1 className="h-display text-4xl">{t('draft.page')}</h1>
      <p className="text-stone mt-3 mb-8 text-sm">{t('draft.lead')}</p>
      {items && (items.length ? <section className="card px-5 sm:px-6 py-3"><Rows locale={locale} items={items} /></section>
        : <div className="empty-state"><Icon name="check" size={22} className="text-gold" /><p className="text-sm text-stone">{t('draft.none')}</p></div>)}
    </div>
  );
}

/** One line on the home, clients, orders and workshop pages, where staff land after a cut: leads to the drafts page. */
export function DraftsLine({ locale, count }: { locale: Locale; count: number }) {
  const t = makeT(locale);
  const path = (usePathname() ?? '').split('/').slice(2).join('/');
  if (!count || !['admin', 'admin/customers', 'admin/orders', 'workshop'].includes(path)) return null;
  return (
    <Link href={`/${locale}/${path.split('/')[0]}/drafts`} className="mb-6 flex items-center gap-3 rounded-[10px] border border-gold/60 bg-gold/10 px-4 py-3 text-sm hover:bg-gold/20 transition">
      <Icon name="edit" size={16} className="text-gold-dark shrink-0" /><span className="flex-1">{t('draft.title')} : <strong className="font-semibold">{count}</strong></span>
      <span className="text-gold-dark whitespace-nowrap">{t('draft.see')} <span className="inline-block rtl:rotate-180">→</span></span>
    </Link>
  );
}
