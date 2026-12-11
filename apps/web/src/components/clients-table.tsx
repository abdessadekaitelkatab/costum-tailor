'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { makeT, type Locale } from '@ct/shared';
import { deleteCustomers } from '@/lib/actions/admin';

export interface ClientRow { id: string; full_name: string | null; email: string | null; phone: string | null; created: string; walkIn: boolean; orders: number; profiles: number }

/** Clients list that fits the screen (no sideways scroll), with row selection and bulk actions. */
export function ClientsTable({ locale, rows, canDelete }: { locale: Locale; rows: ClientRow[]; canDelete: boolean }) {
  const t = makeT(locale);
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const all = rows.length > 0 && sel.size === rows.length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const chosen = rows.filter((r) => sel.has(r.id));
  function exportCsv() {
    const esc = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = [t('common.name'), t('common.email'), t('common.phone'), t('admin.totalOrders'), t('measure.profiles'), t('common.date')];
    const csv = [head, ...chosen.map((r) => [r.full_name, r.email, r.phone, r.orders, r.profiles, r.created])].map((l) => l.map(esc).join(';')).join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'clients.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function remove() {
    if (!window.confirm(t('clients.confirmBulk', { n: chosen.length }))) return;
    start(async () => {
      const r = await deleteCustomers(locale, chosen.map((c) => c.id));
      setMsg(t('clients.bulkDone', { deleted: r.deleted, kept: r.kept }) + (r.error ? ` (${r.error})` : ''));
      setSel(new Set()); router.refresh();
    });
  }
  return (
    <div>
      {sel.size > 0 && (
        <div className="sticky top-16 z-10 bg-ink text-ivory flex flex-wrap items-center gap-3 px-4 py-2.5 mb-3 text-sm">
          <span>{t('clients.selected', { n: sel.size })}</span>
          <button type="button" onClick={exportCsv} className="btn btn-sm !min-h-8 border border-ivory/40 hover:border-gold">{t('clients.exportSel')}</button>
          {canDelete && <button type="button" onClick={remove} disabled={pending} className="btn btn-sm !min-h-8 bg-danger border border-danger text-ivory">{pending ? t('common.saving') : t('clients.deleteSel')}</button>}
          <button type="button" onClick={() => setSel(new Set())} className="ms-auto text-xs underline text-ivory/70">{t('clients.clearSel')}</button>
        </div>
      )}
      {msg && <p className="text-sm mb-3" role="status">{msg}</p>}
      <div className="card"><table className="table table-fixed">
        <thead><tr>
          <th className="w-10"><input type="checkbox" aria-label={t('clients.selectAll')} checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} className="accent-[#B69A70] w-4 h-4" /></th>
          <th>{t('admin.customer')}</th><th className="hidden md:table-cell w-[28%]">{t('clients.contact')}</th>
          <th className="w-24 !text-end">{t('clients.orders')}</th><th className="w-24 !text-end">{t('clients.measures')}</th><th className="w-32">{t('common.date')}</th>
        </tr></thead>
        <tbody>{rows.map((c) => (
          <tr key={c.id} className={sel.has(c.id) ? '!bg-gold/10' : ''}>
            <td data-label=" "><input type="checkbox" aria-label={c.full_name ?? ''} checked={sel.has(c.id)} onChange={() => toggle(c.id)} className="accent-[#B69A70] w-4 h-4" /></td>
            <td className="min-w-0"><span className="flex items-center gap-2 min-w-0"><Link className="link-u font-medium truncate" href={`/${locale}/admin/customers/${c.id}`}>{c.full_name ?? '—'}</Link>{c.walkIn && <span className="badge !text-[0.6rem] shrink-0">{t('shop.walkIn')}</span>}</span>
              <span className="md:hidden block text-xs text-stone truncate" dir="ltr">{[c.phone, c.email].filter(Boolean).join(' · ')}</span></td>
            <td className="hidden md:table-cell"><span className="block truncate" dir="ltr">{c.email ?? '—'}</span><span className="block text-xs text-stone" dir="ltr">{c.phone ?? '—'}</span></td>
            <td className="num">{c.orders}</td><td className="num">{c.profiles}</td><td className="whitespace-nowrap">{c.created}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
