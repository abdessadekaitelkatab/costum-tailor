'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { makeT, type Locale } from '@ct/shared';
import { deleteCustomers } from '@/lib/actions/admin';
import { BulkBar, downloadCsv, toast, useConfirm } from './lux-ui';

export interface ClientRow { id: string; full_name: string | null; email: string | null; phone: string | null; created: string; walkIn: boolean; orders: number; profiles: number; source?: string | null; work?: string | null }

/** Clients list that fits the screen (no sideways scroll), with row selection and bulk actions. */
export function ClientsTable({ locale, rows, canDelete }: { locale: Locale; rows: ClientRow[]; canDelete: boolean }) {
  const t = makeT(locale);
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [ask, dialog] = useConfirm({ confirm: t('common.delete'), cancel: t('common.cancel') });
  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const chosen = rows.filter((r) => sel.has(r.id));
  function exportCsv() {
    downloadCsv('clients.csv', [[t('common.name'), t('common.email'), t('common.phone'), t('work.intake'), t('admin.totalOrders'), t('measure.profiles'), t('common.date')],
      ...chosen.map((r) => [r.full_name, r.email, r.phone, r.work ?? '', r.orders, r.profiles, r.created])]);
    toast(t('clients.exported', { n: chosen.length }));
  }
  async function remove() {
    if (!(await ask({ title: t('clients.deleteSel'), body: t('clients.confirmBulk', { n: chosen.length }), danger: true }))) return;
    start(async () => {
      const r = await deleteCustomers(locale, chosen.map((c) => c.id));
      toast(t('clients.bulkDone', { deleted: r.deleted, kept: r.kept }) + (r.error ? ` (${r.error})` : ''), r.error && !r.deleted ? 'error' : 'ok');
      setSel(new Set()); router.refresh();
    });
  }
  return (
    <div>
      {dialog}
      <BulkBar count={sel.size} label={t('clients.selectedShort')} onClear={() => setSel(new Set())} clearLabel={t('clients.clearSel')}>
        <button type="button" onClick={exportCsv} className="btn btn-sm !min-h-8 border border-ivory/30 hover:border-gold">{t('clients.exportSel')}</button>
        {canDelete && <button type="button" onClick={remove} disabled={pending} className="btn btn-sm !min-h-8 bg-danger border border-danger text-ivory">{pending ? t('common.saving') : t('clients.deleteSel')}</button>}
      </BulkBar>
      <div className="card"><table className="table table-fixed">
        <thead><tr>
          <th className="w-10"><input type="checkbox" aria-label={t('clients.selectAll')} checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} className="accent-[#B69A6A] w-4 h-4" /></th>
          <th>{t('admin.customer')}</th><th className="hidden md:table-cell w-[28%]">{t('clients.contact')}</th>
          <th className="w-24 !text-end">{t('clients.orders')}</th><th className="w-24 !text-end">{t('clients.measures')}</th><th className="w-32">{t('common.date')}</th>
        </tr></thead>
        <tbody>{rows.map((c) => (
          <tr key={c.id} className={sel.has(c.id) ? '!bg-gold/10' : ''}>
            <td data-label=" "><input type="checkbox" aria-label={c.full_name ?? ''} checked={sel.has(c.id)} onChange={() => toggle(c.id)} className="accent-[#B69A6A] w-4 h-4" /></td>
            <td className="min-w-0"><span className="flex items-center gap-2 min-w-0"><Link className="link-u font-medium truncate" href={`/${locale}/admin/customers/${c.id}`}>{c.full_name ?? '—'}</Link>{c.walkIn && <span className="badge !text-[0.6rem] shrink-0">{t('shop.walkIn')}</span>}</span>
              <span className="md:hidden block text-xs text-stone truncate" dir="ltr">{[c.phone, c.email].filter(Boolean).join(' · ')}</span>{(c.work || c.source) && <span className="block text-[11px] text-gold-dark truncate">{[c.work, c.source ? t('source.via', { s: c.source }) : ''].filter(Boolean).join(' · ')}</span>}</td>
            <td className="hidden md:table-cell"><span className="block truncate" dir="ltr">{c.email ?? '—'}</span><span className="block text-xs text-stone" dir="ltr">{c.phone ?? '—'}</span></td>
            <td className="num">{c.orders}</td><td className="num">{c.profiles}</td><td className="whitespace-nowrap">{c.created}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
