import Link from 'next/link';
import { formatDate } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { Empty } from '@/components/ui';
import { DeleteCustomer } from '@/components/delete-customer';

type SP = { q?: string; type?: string; orders?: string; sort?: string };

export default async function AdminCustomers({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const q = sp.q ?? '', type = sp.type ?? '', ord = sp.orders ?? '', sort = sp.sort === 'name' ? 'name' : 'recent';
  const v = await requirePermission(locale, 'customers.view');
  const canDelete = can(v, 'employees.manage');
  const sb = (await supabaseServer())!;
  const term = q.trim().slice(0, 60).replace(/[%,()]/g, ' ');
  let query = sb.from('profiles').select('id,full_name,email,phone,created_at,is_walk_in,orders:orders!orders_customer_id_fkey(id),mp:measurement_profiles!measurement_profiles_user_id_fkey(id)').eq('role', 'customer')
    .order(sort === 'name' ? 'full_name' : 'created_at', { ascending: sort === 'name' }).limit(300);
  if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  if (type === 'shop') query = query.eq('is_walk_in', true);
  if (type === 'online') query = query.eq('is_walk_in', false);
  const { data } = await query;
  let rows = (data ?? []) as unknown as { id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string; is_walk_in: boolean; orders: { id: string }[]; mp: { id: string }[] }[];
  if (ord === 'with') rows = rows.filter((r) => r.orders.length > 0);
  if (ord === 'none') rows = rows.filter((r) => r.orders.length === 0);
  const href = (patch: Partial<SP>) => { const p = new URLSearchParams(Object.entries({ q, type, orders: ord, sort, ...patch }).filter(([, x]) => x && x !== 'recent') as [string, string][]); const s = p.toString(); return s ? `?${s}` : '?'; };
  const chip = (on: boolean, label: string, to: string) => <Link key={label} href={to} className={`px-3 py-1.5 text-xs border ${on ? 'bg-ink text-ivory border-ink' : 'hairline bg-white hover:border-stone'}`}>{label}</Link>;
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4"><AdminHeader eyebrow={t('admin.title')} title={t('admin.customers')} />
        {can(v, 'measurements.manage') && <Link className="btn btn-primary btn-sm mb-8" href={`/${locale}/admin/customers/new`}>+ {t('shop.newClient')}</Link>}</div>
      <form className="flex gap-3 mb-4"><input name="q" defaultValue={q} placeholder={`${t('common.name')}, ${t('common.email')}, ${t('common.phone')}`} className="field !min-h-10 max-w-sm" aria-label={t('common.search')} />
        {type && <input type="hidden" name="type" value={type} />}{ord && <input type="hidden" name="orders" value={ord} />}{sort !== 'recent' && <input type="hidden" name="sort" value={sort} />}
        <button className="btn btn-ghost btn-sm">{t('common.search')}</button>
        <a className="btn btn-ghost btn-sm ms-auto" href="/api/admin/export?kind=customers">{t('admin.exportCsv')}</a></form>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mb-6 text-sm">
        <div className="flex items-center gap-2"><span className="label !mb-0">{t('clients.type')}</span>{[chip(!type, t('clients.filterAll'), href({ type: '' })), chip(type === 'shop', t('clients.filterShop'), href({ type: 'shop' })), chip(type === 'online', t('clients.filterOnline'), href({ type: 'online' }))]}</div>
        <div className="flex items-center gap-2"><span className="label !mb-0">{t('clients.orders')}</span>{[chip(!ord, t('clients.filterAll'), href({ orders: '' })), chip(ord === 'with', t('clients.filterWithOrders'), href({ orders: 'with' })), chip(ord === 'none', t('clients.filterNoOrders'), href({ orders: 'none' }))]}</div>
        <div className="flex items-center gap-2"><span className="label !mb-0">{t('clients.sort')}</span>{[chip(sort === 'recent', t('clients.sortRecent'), href({ sort: 'recent' })), chip(sort === 'name', t('clients.sortName'), href({ sort: 'name' }))]}</div>
        <span className="text-stone text-xs ms-auto">{t('clients.count', { n: rows.length })}</span>
      </div>
      {rows.length === 0 ? <Empty>{t('common.empty')}</Empty> : (
        <div className="overflow-x-auto card"><table className="table">
          <thead><tr><th>{t('common.name')}</th><th>{t('common.email')}</th><th>{t('common.phone')}</th><th>{t('admin.totalOrders')}</th><th>{t('measure.profiles')}</th><th>{t('common.date')}</th>{canDelete && <th></th>}</tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id}><td><Link className="link-u font-medium" href={`/${locale}/admin/customers/${c.id}`}>{c.full_name ?? '—'}</Link>{c.is_walk_in && <span className="badge ms-2">{t('shop.walkIn')}</span>}</td><td dir="ltr" className="!text-start">{c.email ?? '—'}</td><td dir="ltr" className="!text-start">{c.phone ?? '—'}</td><td>{c.orders.length}</td><td>{c.mp.length}</td><td>{formatDate(c.created_at, locale)}</td>
              {canDelete && <td>{c.orders.length === 0 ? <DeleteCustomer id={c.id} locale={locale} label={t('clients.delete')} confirm={t('clients.confirmDelete')} pendingLabel={t('common.saving')} /> : null}</td>}</tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
