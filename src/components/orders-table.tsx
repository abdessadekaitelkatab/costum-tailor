'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { makeT, type Locale } from '@ct/shared';
import { deleteOrders } from '@/lib/actions/admin';
import { BulkBar, downloadCsv, toast, useConfirm } from './lux-ui';

export interface OrderRow { id: string; number: string; customer: string; contact: string; statusLabel: string; statusTone: 'ok' | 'danger' | 'new' | ''; items: number; placed: string; due: string; total: string; rest: string; restOpen: boolean; work?: string; dueNote?: string; dueTone?: 'late' | 'today' | 'ready'; remind?: string; group?: string; groupHref?: string }

const DUE_TONE = { late: 'text-danger font-medium', today: 'text-gold-dark font-medium', ready: 'text-gold-dark' };

const TONE = { ok: '!text-ok !border-ok/40', danger: '!text-danger !border-danger/40', new: '!border-gold !text-gold-dark', '': '' };

/** Orders list with row selection: export or delete the chosen orders (delete for admins only). */
export function OrdersTable({ locale, rows, canDelete }: { locale: Locale; rows: OrderRow[]; canDelete: boolean }) {
  const t = makeT(locale);
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [ask, dialog] = useConfirm({ confirm: t('common.delete'), cancel: t('common.cancel') });
  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const chosen = rows.filter((r) => sel.has(r.id));
  function exportCsv() {
    downloadCsv('commandes.csv', [['N°', t('work.service'), t('admin.customer'), t('common.status'), t('admin.items'), t('admin.placed'), t('account.estimated'), t('common.total'), t('account.remaining')],
      ...chosen.map((r) => [r.number, r.work ?? '', r.customer, r.statusLabel, r.items, r.placed, r.due, r.total, r.rest])]);
    toast(t('ordersBulk.exported', { n: chosen.length }));
  }
  async function remove() {
    if (!(await ask({ title: t('ordersBulk.deleteSel'), body: t('ordersBulk.confirm', { n: chosen.length }), danger: true }))) return;
    start(async () => {
      const r = await deleteOrders(locale, chosen.map((c) => c.id));
      toast(t('ordersBulk.done', { n: r.deleted }) + (r.error ? ` (${r.error})` : ''), r.error && !r.deleted ? 'error' : 'ok');
      setSel(new Set()); router.refresh();
    });
  }
  const box = 'accent-[#B69A6A] w-4 h-4';
  return (
    <div>
      {dialog}
      <BulkBar count={sel.size} label={t('clients.selectedShort')} onClear={() => setSel(new Set())} clearLabel={t('clients.clearSel')}>
        <button type="button" onClick={exportCsv} className="btn btn-sm !min-h-8 border border-ivory/30 hover:border-gold">{t('ordersBulk.exportSel')}</button>
        {canDelete && <button type="button" onClick={remove} disabled={pending} className="btn btn-sm !min-h-8 bg-danger border border-danger text-ivory">{pending ? t('common.saving') : t('ordersBulk.deleteSel')}</button>}
      </BulkBar>
      <div className="card"><table className="table table-fixed">
        <thead><tr>
          <th className="w-10"><input type="checkbox" aria-label={t('clients.selectAll')} checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} className={box} /></th>
          <th className="w-[8.5rem]">N°</th><th>{t('admin.customer')}</th><th className="w-[11rem]">{t('common.status')}</th>
          <th className="hidden xl:table-cell w-[7.5rem]">{t('admin.placed')}</th><th className="hidden lg:table-cell w-[7.5rem]">{t('account.estimated')}</th>
          <th className="w-[8.5rem] !text-end">{t('common.total')}</th><th className="hidden md:table-cell w-[8.5rem] !text-end">{t('account.remaining')}</th>
        </tr></thead>
        <tbody>{rows.map((o) => (
          <tr key={o.id} className={sel.has(o.id) ? '!bg-gold/10' : ''}>
            <td data-label=" "><input type="checkbox" aria-label={o.number} checked={sel.has(o.id)} onChange={() => toggle(o.id)} className={box} /></td>
            <td data-label="N°" className="whitespace-nowrap"><Link className="link-u font-medium" dir="ltr" href={`/${locale}/admin/orders/${o.id}`}>{o.number}</Link>
              <span className="xl:hidden block text-xs text-stone">{o.placed}</span>{o.work && <span className="block text-[11px] text-gold-dark truncate">{o.work}</span>}</td>
            <td data-label={t('admin.customer')} className="min-w-0"><span className="block truncate font-medium">{o.customer}</span><span className="block text-xs text-stone truncate" dir="ltr">{o.contact} · {o.items} {t('admin.items').toLowerCase()}</span>
              {o.group && o.groupHref && <Link href={o.groupHref} className="mt-1 inline-flex max-w-full items-center rounded-full border border-gold/50 px-2 py-0.5 text-[11px] text-gold-dark hover:bg-gold/10"><span className="truncate">{o.group}</span></Link>}</td>
            <td data-label={t('common.status')}><span className={`badge max-w-full overflow-hidden text-ellipsis ${TONE[o.statusTone]}`}>{o.statusLabel}</span>
              {o.dueNote && o.dueTone && <span className={`lg:hidden block mt-1 text-[11px] ${DUE_TONE[o.dueTone]}`}>{o.dueNote}</span>}
              {o.remind && <a href={o.remind} target="_blank" rel="noopener noreferrer" className="mt-1.5 flex w-fit ms-auto md:ms-0 items-center gap-1 rounded-full bg-[#25D366]/15 px-2.5 py-0.5 text-[11px] font-medium text-ink hover:bg-[#25D366]/30">{t('due.remind')} →</a>}</td>
            <td className="hidden xl:table-cell whitespace-nowrap">{o.placed}</td>
            <td className="hidden lg:table-cell whitespace-nowrap">{o.due}{o.dueNote && o.dueTone && <span className={`block text-[11px] ${DUE_TONE[o.dueTone]}`}>{o.dueNote}</span>}</td>
            <td data-label={t('common.total')} className="num">{o.total}</td>
            <td data-label={t('account.remaining')} className={`hidden md:table-cell num ${o.restOpen ? 'text-danger' : 'text-ok'}`}>{o.rest}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
