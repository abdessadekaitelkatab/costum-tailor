'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { formatDate, makeT, type Locale } from '@ct/shared';
import { DRAFTS_CHANGED, listDrafts, removeDraft, useDraftScope, type Draft } from '@/lib/drafts';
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

/** The unfinished entries of this account on this device: continue or delete. */
export function DraftList({ locale, scope, onOpen }: { locale: Locale; scope: string; onOpen?: (d: Draft) => void }) {
  const t = makeT(locale);
  const [items, setItems] = useState<Draft[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => {
    const load = () => setItems(listDrafts(scope));
    load();
    window.addEventListener(DRAFTS_CHANGED, load); window.addEventListener('storage', load);
    return () => { window.removeEventListener(DRAFTS_CHANGED, load); window.removeEventListener('storage', load); };
  }, [scope]);
  if (!items.length) return null;
  return (
    <section className="card !shadow-none !border-gold/60 px-5 py-4 mb-6" aria-label={t('draft.title')}>
      <h2 className="label flex items-center gap-2 !mb-1"><Icon name="edit" size={15} className="text-gold-dark" />{t('draft.title')}</h2>
      <ul className="divide-y divide-line">
        {items.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 text-sm">
            <span className="flex-1 min-w-[11rem]"><span className="block font-medium">{d.label}{d.detail ? ` · ${d.detail}` : ''}</span><span className="block text-xs text-stone">{when(d.at, locale)}</span></span>
            <span className="flex items-center gap-2">
              {asking === d.id ? <>
                <button type="button" className="btn btn-sm !bg-danger !text-ivory !border-danger" onClick={() => { setAsking(null); removeDraft(scope, d.id); }}>{t('draft.delete')}</button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(null)}>{t('common.cancel')}</button>
              </> : <>
                <button type="button" className="btn btn-sm btn-ghost !text-danger" onClick={() => setAsking(d.id)}>{t('draft.delete')}</button>
                {onOpen ? <button type="button" className="btn btn-sm btn-primary" onClick={() => onOpen(d)}>{t('draft.resume')}</button>
                  : <Link className="btn btn-sm btn-primary" href={d.href}>{t('draft.resume')}</Link>}
              </>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Home, clients, orders and workshop pages: where staff land after a cut or a reload. */
export function StaffDrafts({ locale }: { locale: Locale }) {
  const scope = useDraftScope();
  const path = (usePathname() ?? '').split('/').slice(2).join('/');
  if (!scope || !['admin', 'admin/customers', 'admin/orders', 'workshop'].includes(path)) return null;
  return <DraftList locale={locale} scope={scope} />;
}
