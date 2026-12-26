'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { makeT, type Locale } from '@ct/shared';
import { removeFabrics, restoreFabrics } from '@/lib/actions/admin';
import { BulkBar, toast, useConfirm } from './lux-ui';

export interface FabricRow { id: string; sku: string; name: string; detail: string; supplier: string | null; stock: string | null; low: boolean; supplement: string | null; on: boolean; statusLabel: string; archived: boolean }

/** Tissus list with row selection: several fabrics removed at once (unused ones deleted, used ones archived), or restored. */
export function FabricsTable({ locale, rows, archivedView }: { locale: Locale; rows: FabricRow[]; archivedView: boolean }) {
  const t = makeT(locale);
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [ask, dialog] = useConfirm({ confirm: t('fab.deleteSel'), cancel: t('common.cancel') });
  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = rows.filter((r) => sel.has(r.id)).map((r) => r.id);

  async function remove() {
    if (!(await ask({ title: t('fab.confirmTitle'), body: t('fab.confirmBulk', { n: ids.length }), danger: true }))) return;
    start(async () => {
      const r = await removeFabrics(locale, ids);
      toast(r.error ?? t('fab.bulkDone', { deleted: r.deleted, archived: r.archived }), r.error ? 'error' : 'ok');
      setSel(new Set()); router.refresh();
    });
  }
  function restore() {
    start(async () => {
      const r = await restoreFabrics(locale, ids);
      toast(r.error ?? t('fab.restored', { n: r.restored }), r.error ? 'error' : 'ok');
      setSel(new Set()); router.refresh();
    });
  }

  return (
    <div>
      {dialog}
      <BulkBar count={sel.size} label={t('clients.selectedShort')} onClear={() => setSel(new Set())} clearLabel={t('clients.clearSel')}>
        {archivedView
          ? <button type="button" onClick={restore} disabled={pending} className="btn btn-sm !min-h-8 btn-gold">{pending ? t('common.saving') : t('fab.restoreSel')}</button>
          : <button type="button" onClick={remove} disabled={pending} className="btn btn-sm !min-h-8 bg-danger border border-danger text-ivory">{pending ? t('common.saving') : t('fab.deleteSel')}</button>}
      </BulkBar>
      <div className="card"><table className="table table-fixed">
        <thead><tr>
          <th className="w-10"><input type="checkbox" aria-label={t('fab.selectAll')} checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} className="accent-[#B69A6A] w-4 h-4" /></th>
          <th className="w-[9.5rem]">{t('admin.reference')}</th><th>{t('admin.fabrics')}</th>
          <th className="hidden lg:table-cell w-[11rem]">{t('admin.supplier')}</th><th className="hidden sm:table-cell w-[6.5rem] !text-end">{t('admin.stock')}</th>
          <th className="w-[7.5rem] !text-end">{t('catalog.supplement')}</th><th className="hidden md:table-cell w-[10.5rem]">{t('common.status')}</th>
        </tr></thead>
        <tbody>{rows.map((f) => (
          <tr key={f.id} className={sel.has(f.id) ? '!bg-gold/10' : ''}>
            <td data-label=" "><input type="checkbox" aria-label={f.sku} checked={sel.has(f.id)} onChange={() => toggle(f.id)} className="accent-[#B69A6A] w-4 h-4" /></td>
            <td><Link href={`/${locale}/admin/fabrics/${f.id}`} className="link-u font-semibold tracking-[0.06em] whitespace-nowrap" dir="ltr">{f.sku}</Link></td>
            <td className="min-w-0"><div className="min-w-0 w-full text-start"><Link href={`/${locale}/admin/fabrics/${f.id}`} className="block truncate font-medium hover:text-gold-dark">{f.name}</Link>
              <span className="block text-xs text-stone truncate">{f.detail}</span>
              <span className={`md:hidden block text-[11px] mt-0.5 ${f.on ? 'text-ok' : 'text-stone'}`}>{f.statusLabel}</span></div></td>
            <td className="hidden lg:table-cell truncate text-stone">{f.supplier ?? '—'}</td>
            <td className={`hidden sm:table-cell num ${f.low ? 'text-danger font-medium' : ''}`}>{f.stock ?? '—'}</td>
            <td data-label={t('catalog.supplement')} className="num">{f.supplement ?? '—'}</td>
            <td className="hidden md:table-cell"><span className={`badge ${f.on ? '!text-ok !border-ok/40' : '!text-stone'}`}>{f.statusLabel}</span></td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
