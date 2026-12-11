import Link from 'next/link';
import { formatDate, formatMoney, lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, StatusBadge } from '@/components/admin-bits';
import { Empty } from '@/components/ui';

type Row = { id: string; order_number: string; status: string; total: number; amount_paid: number; amount_refunded: number; created_at: string; estimated_completion: string | null; payment_method: string; customer: { full_name: string | null; email: string | null } | null; items: { id: string }[] };
const PAGE = 30;

export default async function AdminOrders({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  await requirePermission(locale, 'orders.view_all');
  const sb = (await supabaseServer())!;
  const page = Math.max(1, Number(sp.page) || 1);
  const { data: statuses } = await sb.from('order_statuses').select('code,name').order('sort');
  let q = sb.from('orders').select('id,order_number,status,total,amount_paid,amount_refunded,created_at,estimated_completion,payment_method,customer:profiles!orders_customer_id_fkey(full_name,email),items:order_items(id)', { count: 'exact' })
    .order('created_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.status && statuses?.some((s) => s.code === sp.status)) q = q.eq('status', sp.status);
  const term = (sp.q ?? '').trim().slice(0, 60);
  if (term) {
    const safe = term.replace(/[%,()]/g, ' ');
    const { data: people } = await sb.from('profiles').select('id').or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%`).limit(50);
    const ids = (people ?? []).map((p) => p.id);
    q = ids.length ? q.or(`order_number.ilike.%${safe}%,customer_id.in.(${ids.join(',')})`) : q.ilike('order_number', `%${safe}%`);
  }
  const { data, count } = await q;
  const rows = (data ?? []) as unknown as Row[];
  const st = statuses ?? [];
  const qs = (p: number) => `?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), ...(term ? { q: term } : {}), page: String(p) })}`;
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.orders')} />
      <form className="flex flex-wrap gap-3 mb-6">
        <input name="q" defaultValue={term} placeholder={t('admin.searchOrders')} className="field !min-h-10 max-w-xs" aria-label={t('common.search')} />
        <select name="status" defaultValue={sp.status ?? ''} className="field !min-h-10 max-w-xs" aria-label={t('common.status')}>
          <option value="">{t('admin.filterStatus')}</option>
          {st.map((s) => <option key={s.code} value={s.code}>{lt(s.name, locale)}</option>)}
        </select>
        <button className="btn btn-ghost btn-sm">{t('common.filter')}</button>
        <a className="btn btn-ghost btn-sm ms-auto" href={`/api/admin/export?kind=orders${sp.status ? `&status=${sp.status}` : ''}`}>{t('admin.exportCsv')}</a>
      </form>
      {rows.length === 0 ? <Empty>{t('common.empty')}</Empty> : (
        <div className="overflow-x-auto card"><table className="table">
          <thead><tr><th>N°</th><th>{t('admin.customer')}</th><th>{t('common.status')}</th><th>{t('admin.items')}</th><th>{t('admin.placed')}</th><th>{t('account.estimated')}</th><th className="!text-end">{t('common.total')}</th><th className="!text-end">{t('account.remaining')}</th></tr></thead>
          <tbody>{rows.map((o) => (
            <tr key={o.id}>
              <td className="whitespace-nowrap"><Link className="link-u font-medium" dir="ltr" href={`/${locale}/admin/orders/${o.id}`}>{o.order_number}</Link></td>
              <td>{o.customer?.full_name ?? '—'}<div className="text-xs text-stone">{o.customer?.email}</div></td>
              <td><StatusBadge code={o.status} statuses={st} locale={locale} /></td>
              <td>{o.items.length}</td>
              <td className="whitespace-nowrap">{formatDate(o.created_at, locale, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
              <td className="whitespace-nowrap">{o.estimated_completion ? formatDate(o.estimated_completion, locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
              <td className="num">{formatMoney(o.total, locale)}</td>
              <td className="num">{formatMoney(Math.max(0, o.total - (o.amount_paid - o.amount_refunded)), locale)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {(count ?? 0) > PAGE && (
        <nav className="flex justify-between mt-6 text-sm">
          {page > 1 ? <Link className="btn btn-ghost btn-sm" href={qs(page - 1)}>{t('common.previous')}</Link> : <span />}
          {page * PAGE < (count ?? 0) && <Link className="btn btn-ghost btn-sm" href={qs(page + 1)}>{t('common.next')}</Link>}
        </nav>
      )}
    </div>
  );
}
