import Link from 'next/link';
import { ATELIERS, CLIENT_SOURCES, SERVICES, formatDate, isAtelier, isClientSource, isService } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { Icon } from '@/components/lux-icons';
import { FilterForm } from '@/components/lux-ui';
import { ClientsTable } from '@/components/clients-table';

type SP = { q?: string; type?: string; orders?: string; sort?: string; src?: string; at?: string; svc?: string };

export default async function AdminCustomers({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const q = sp.q ?? '', type = sp.type ?? '', ord = sp.orders ?? '', sort = sp.sort === 'name' ? 'name' : 'recent', src = isClientSource(sp.src) ? sp.src : '', at = isAtelier(sp.at) ? sp.at : '', svc = isService(sp.svc) ? sp.svc : '';
  const v = await requirePermission(locale, 'customers.view');
  const canDelete = can(v, 'employees.manage');
  const sb = (await supabaseServer())!;
  const term = q.trim().slice(0, 60).replace(/[%,()]/g, ' ');
  let query = sb.from('profiles').select('id,full_name,email,phone,created_at,is_walk_in,acquisition_source,atelier,service_request,make_request,orders:orders!orders_customer_id_fkey(id),mp:measurement_profiles!measurement_profiles_user_id_fkey(id)').eq('role', 'customer')
    .order(sort === 'name' ? 'full_name' : 'created_at', { ascending: sort === 'name' }).limit(300);
  if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  if (type === 'shop') query = query.eq('is_walk_in', true);
  if (type === 'online') query = query.eq('is_walk_in', false);
  if (src) query = query.eq('acquisition_source', src);
  if (at) query = query.eq('atelier', at);
  if (svc) query = query.eq('service_request', svc);
  const { data } = await query;
  let rows = (data ?? []) as unknown as { id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string; is_walk_in: boolean; acquisition_source: string | null; atelier: string | null; service_request: string | null; make_request: string | null; orders: { id: string }[]; mp: { id: string }[] }[];
  if (ord === 'with') rows = rows.filter((r) => r.orders.length > 0);
  if (ord === 'none') rows = rows.filter((r) => r.orders.length === 0);
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.customers')} image="/models/atelier-tape.webp" lead={t('clients.count', { n: rows.length })}
        action={can(v, 'measurements.manage') ? { href: `/${locale}/admin/customers/new`, label: t('shop.newClient') } : undefined}>
        <a className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href={`/api/admin/export?${new URLSearchParams({ kind: 'customers', locale, ...(q ? { q } : {}), ...(type ? { type } : {}), ...(ord ? { orders: ord } : {}), ...(src ? { src } : {}), ...(at ? { at } : {}), ...(svc ? { svc } : {}) })}`}>{t('admin.exportCsv')}</a>
      </AdminHeader>
      <FilterForm className="card !shadow-none p-4 sm:p-5 mb-5 grid gap-3 sm:gap-4 grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 items-end">
        <div className="col-span-2 md:col-span-3 2xl:col-span-4"><label className="label" htmlFor="f-q">{t('common.search')}</label>
          <div className="relative"><Icon name="search" size={17} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-stone pointer-events-none" />
            <input id="f-q" name="q" type="search" defaultValue={q} placeholder={`${t('common.name')}, ${t('common.email')}, ${t('common.phone')}`} className="field !min-h-11 !ps-10" /></div></div>
        <div className="col-span-2 md:col-span-3 2xl:col-span-2 order-last 2xl:order-none flex gap-2 md:justify-end">
          <button className="btn btn-primary btn-sm !min-h-11 flex-1 md:flex-none md:px-8 2xl:flex-1">{t('common.filter')}</button>
          {(q || type || ord || src || at || svc || sort !== 'recent') && <Link href="?" className="btn btn-ghost btn-sm !min-h-11 flex-1 md:flex-none md:px-8 2xl:flex-1">{t('common.reset')}</Link>}
        </div>
        <div><label className="label" htmlFor="f-at">{t('work.atelier')}</label>
          <select id="f-at" name="at" defaultValue={at} className="field !min-h-11"><option value="">{t('clients.filterAll')}</option>{ATELIERS.map((a) => <option key={a} value={a}>{t(`work.${a}`)}</option>)}</select></div>
        <div><label className="label" htmlFor="f-svc">{t('work.service')}</label>
          <select id="f-svc" name="svc" defaultValue={svc} className="field !min-h-11"><option value="">{t('work.allServices')}</option>{SERVICES.map((a) => <option key={a} value={a}>{t(`work.${a}`)}</option>)}</select></div>
        <div><label className="label" htmlFor="f-type">{t('clients.type')}</label>
          <select id="f-type" name="type" defaultValue={type} className="field !min-h-11"><option value="">{t('clients.filterAll')}</option><option value="shop">{t('clients.filterShop')}</option><option value="online">{t('clients.filterOnline')}</option></select></div>
        <div><label className="label" htmlFor="f-ord">{t('clients.orders')}</label>
          <select id="f-ord" name="orders" defaultValue={ord} className="field !min-h-11"><option value="">{t('clients.filterAll')}</option><option value="with">{t('clients.filterWithOrders')}</option><option value="none">{t('clients.filterNoOrders')}</option></select></div>
        <div><label className="label" htmlFor="f-src">{t('source.label')}</label>
          <select id="f-src" name="src" defaultValue={src} className="field !min-h-11"><option value="">{t('clients.filterAll')}</option>{CLIENT_SOURCES.map((c) => <option key={c} value={c}>{t(`source.${c}`)}</option>)}</select></div>
        <div><label className="label" htmlFor="f-sort">{t('clients.sort')}</label>
          <select id="f-sort" name="sort" defaultValue={sort} className="field !min-h-11"><option value="recent">{t('clients.sortRecent')}</option><option value="name">{t('clients.sortName')}</option></select></div>
      </FilterForm>
      {rows.length === 0 ? <div className="empty-state"><Icon name="customers" size={26} className="text-gold" /><p className="font-serif text-2xl">{t('pages.noClients')}</p><p className="text-sm text-stone">{t('pages.noClientsLead')}</p></div> : (
        <ClientsTable locale={locale} canDelete={canDelete} rows={rows.map((c) => ({ id: c.id, full_name: c.full_name, email: c.email, phone: c.phone, created: formatDate(c.created_at, locale, { day: 'numeric', month: 'short', year: 'numeric' }), walkIn: c.is_walk_in, orders: c.orders.length, profiles: c.mp.length, source: isClientSource(c.acquisition_source) ? t(`source.${c.acquisition_source}`) : null,
          work: [isAtelier(c.atelier) ? t(`work.${c.atelier}`) : '', isService(c.service_request) ? `${t(c.service_request === 'retouche' ? 'work.retouche' : 'work.costumeShort')}${c.service_request === 'costume' && (c.make_request === 'machine' || c.make_request === 'handmade') ? ` · ${t(`work.${c.make_request}`)}` : ''}` : ''].filter(Boolean).join(' · ') || null }))} />
      )}
    </div>
  );
}
