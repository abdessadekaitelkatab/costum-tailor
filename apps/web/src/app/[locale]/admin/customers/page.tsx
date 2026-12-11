import Link from 'next/link';
import { CLIENT_SOURCES, formatDate, isClientSource } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { Icon } from '@/components/lux-icons';
import { SourceIcon } from '@/components/source-picker';
import { ClientsTable } from '@/components/clients-table';

type SP = { q?: string; type?: string; orders?: string; sort?: string; src?: string };

export default async function AdminCustomers({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const q = sp.q ?? '', type = sp.type ?? '', ord = sp.orders ?? '', sort = sp.sort === 'name' ? 'name' : 'recent', src = isClientSource(sp.src) ? sp.src : '';
  const v = await requirePermission(locale, 'customers.view');
  const canDelete = can(v, 'employees.manage');
  const sb = (await supabaseServer())!;
  const term = q.trim().slice(0, 60).replace(/[%,()]/g, ' ');
  let query = sb.from('profiles').select('id,full_name,email,phone,created_at,is_walk_in,acquisition_source,orders:orders!orders_customer_id_fkey(id),mp:measurement_profiles!measurement_profiles_user_id_fkey(id)').eq('role', 'customer')
    .order(sort === 'name' ? 'full_name' : 'created_at', { ascending: sort === 'name' }).limit(300);
  if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  if (type === 'shop') query = query.eq('is_walk_in', true);
  if (type === 'online') query = query.eq('is_walk_in', false);
  if (src) query = query.eq('acquisition_source', src);
  const { data } = await query;
  let rows = (data ?? []) as unknown as { id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string; is_walk_in: boolean; acquisition_source: string | null; orders: { id: string }[]; mp: { id: string }[] }[];
  if (ord === 'with') rows = rows.filter((r) => r.orders.length > 0);
  if (ord === 'none') rows = rows.filter((r) => r.orders.length === 0);
  const href = (patch: Partial<SP>) => { const p = new URLSearchParams(Object.entries({ q, type, orders: ord, sort, src, ...patch }).filter(([, x]) => x && x !== 'recent') as [string, string][]); const s = p.toString(); return s ? `?${s}` : '?'; };
  const chip = (on: boolean, label: React.ReactNode, to: string, key?: string) => <Link key={key ?? String(label)} href={to} className={`chip ${on ? 'is-on' : ''}`}>{label}</Link>;
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.customers')} image="/models/atelier-tape.webp" lead={t('clients.count', { n: rows.length })}
        action={can(v, 'measurements.manage') ? { href: `/${locale}/admin/customers/new`, label: t('shop.newClient') } : undefined}>
        <a className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href="/api/admin/export?kind=customers">{t('admin.exportCsv')}</a>
      </AdminHeader>
      <form className="flex flex-wrap gap-3 mb-5">
        <label className="search-pill !bg-white !border-line flex-1 min-w-[16rem] max-w-md"><Icon name="search" size={17} className="text-stone" />
          <input name="q" defaultValue={q} placeholder={`${t('common.name')}, ${t('common.email')}, ${t('common.phone')}`} className="bg-transparent outline-none flex-1 text-sm" aria-label={t('common.search')} /></label>
        {type && <input type="hidden" name="type" value={type} />}{ord && <input type="hidden" name="orders" value={ord} />}{sort !== 'recent' && <input type="hidden" name="sort" value={sort} />}{src && <input type="hidden" name="src" value={src} />}
        <button className="btn btn-primary btn-sm">{t('common.search')}</button>
      </form>
      <div className="card !shadow-none p-4 mb-5 space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-center gap-2"><span className="label !mb-0 w-20">{t('clients.type')}</span>{[chip(!type, t('clients.filterAll'), href({ type: '' })), chip(type === 'shop', t('clients.filterShop'), href({ type: 'shop' })), chip(type === 'online', t('clients.filterOnline'), href({ type: 'online' }))]}</div>
          <div className="flex flex-wrap items-center gap-2"><span className="label !mb-0">{t('clients.orders')}</span>{[chip(!ord, t('clients.filterAll'), href({ orders: '' })), chip(ord === 'with', t('clients.filterWithOrders'), href({ orders: 'with' })), chip(ord === 'none', t('clients.filterNoOrders'), href({ orders: 'none' }))]}</div>
          <div className="flex flex-wrap items-center gap-2"><span className="label !mb-0">{t('clients.sort')}</span>{[chip(sort === 'recent', t('clients.sortRecent'), href({ sort: 'recent' })), chip(sort === 'name', t('clients.sortName'), href({ sort: 'name' }))]}</div>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1"><span className="label !mb-0 w-20 shrink-0">{t('source.label')}</span>
          {[chip(!src, t('clients.filterAll'), href({ src: '' }), 'src-all'), ...CLIENT_SOURCES.map((c) => chip(src === c, <><SourceIcon code={c} size={14} />{t(`source.${c}`)}</>, href({ src: c }), c))]}</div>
      </div>
      {rows.length === 0 ? <div className="empty-state"><Icon name="customers" size={26} className="text-gold" /><p className="font-serif text-2xl">{t('pages.noClients')}</p><p className="text-sm text-stone">{t('pages.noClientsLead')}</p></div> : (
        <ClientsTable locale={locale} canDelete={canDelete} rows={rows.map((c) => ({ id: c.id, full_name: c.full_name, email: c.email, phone: c.phone, created: formatDate(c.created_at, locale, { day: 'numeric', month: 'short', year: 'numeric' }), walkIn: c.is_walk_in, orders: c.orders.length, profiles: c.mp.length, source: isClientSource(c.acquisition_source) ? t(`source.${c.acquisition_source}`) : null }))} />
      )}
    </div>
  );
}
