import Link from 'next/link';
import { formatDate, formatMoney, lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { OrdersTable } from '@/components/orders-table';
import { Icon } from '@/components/lux-icons';

type Row = { id: string; order_number: string; status: string; total: number; amount_paid: number; amount_refunded: number; created_at: string; estimated_completion: string | null; payment_method: string; customer: { full_name: string | null; email: string | null } | null; items: { id: string }[] };
const PAGE = 50;

export default async function AdminOrders({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requirePermission(locale, 'orders.view_all');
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
  const fmt = (d: string) => formatDate(d, locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const tone = (c: string) => (c === 'cancelled' ? 'danger' : ['ready', 'shipped', 'delivered'].includes(c) ? 'ok' : c === 'received' ? 'new' : '') as 'ok' | 'danger' | 'new' | '';
  const chip = (code: string, label: string) => <Link key={code || 'all'} href={`?${new URLSearchParams({ ...(code ? { status: code } : {}), ...(term ? { q: term } : {}) })}`} className={`chip ${(sp.status ?? '') === code ? 'is-on' : ''}`}>{label}</Link>;
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.orders')} image="/models/atelier-tailor.webp" lead={t('pages.ordersLead', { n: count ?? 0 })}>
        <a className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href={`/api/admin/export?kind=orders${sp.status ? `&status=${sp.status}` : ''}`}>{t('admin.exportCsv')}</a>
      </AdminHeader>
      <form className="flex flex-wrap gap-3 mb-4">
        <label className="search-pill !bg-white !border-line flex-1 min-w-[16rem] max-w-md"><Icon name="search" size={17} className="text-stone" />
          <input name="q" defaultValue={term} placeholder={t('admin.searchOrders')} className="bg-transparent outline-none flex-1 text-sm" aria-label={t('common.search')} /></label>
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <button className="btn btn-primary btn-sm">{t('common.search')}</button>
      </form>
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4 -mx-1 px-1">{[chip('', t('admin.filterStatus')), ...st.map((x) => chip(x.code, lt(x.name, locale)))]}</div>
      {rows.length === 0 ? <div className="empty-state"><Icon name="orders" size={26} className="text-gold" /><p className="font-serif text-2xl">{t('pages.noOrders')}</p><p className="text-sm text-stone">{t('pages.noOrdersLead')}</p></div> : (
        <OrdersTable locale={locale} canDelete={can(v, 'employees.manage')} rows={rows.map((o) => {
          const rest = Math.max(0, o.total - (o.amount_paid - o.amount_refunded));
          return { id: o.id, number: o.order_number, customer: o.customer?.full_name ?? '—', contact: o.customer?.email ?? '', statusLabel: lt(st.find((x) => x.code === o.status)?.name, locale) || o.status, statusTone: tone(o.status),
            items: o.items.length, placed: fmt(o.created_at), due: o.estimated_completion ? fmt(o.estimated_completion) : '—', total: formatMoney(o.total, locale), rest: rest > 0 ? formatMoney(rest, locale) : t('cash.settled'), restOpen: rest > 0 };
        })} />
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
