import Link from 'next/link';
import { ATELIERS, SERVICES, formatDate, formatMoney, isAtelier, isService, lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { OrdersTable } from '@/components/orders-table';
import { Icon } from '@/components/lux-icons';
import { FilterForm } from '@/components/lux-ui';

type Row = { id: string; order_number: string; status: string; atelier: string | null; service: string; make: string | null; retouche_lines: unknown[]; total: number; amount_paid: number; amount_refunded: number; created_at: string; estimated_completion: string | null; payment_method: string; customer: { full_name: string | null; email: string | null } | null; items: { id: string }[] };
const PAGE = 50;

export default async function AdminOrders({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string; page?: string; at?: string; svc?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requirePermission(locale, 'orders.view_all');
  const sb = (await supabaseServer())!;
  const page = Math.max(1, Number(sp.page) || 1);
  const { data: statuses } = await sb.from('order_statuses').select('code,name').order('sort');
  let q = sb.from('orders').select('id,order_number,status,atelier,service,make,retouche_lines,total,amount_paid,amount_refunded,created_at,estimated_completion,payment_method,customer:profiles!orders_customer_id_fkey(full_name,email),items:order_items(id)', { count: 'exact' })
    .order('created_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.status && statuses?.some((s) => s.code === sp.status)) q = q.eq('status', sp.status);
  const at = isAtelier(sp.at) ? sp.at : '', svc = isService(sp.svc) ? sp.svc : '';
  if (at) q = q.eq('atelier', at);
  if (svc) q = q.eq('service', svc);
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
  const qs = (p: number) => `?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), ...(term ? { q: term } : {}), ...(at ? { at } : {}), ...(svc ? { svc } : {}), page: String(p) })}`;
  const fmt = (d: string) => formatDate(d, locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const tone = (c: string) => (c === 'cancelled' ? 'danger' : ['ready', 'shipped', 'delivered'].includes(c) ? 'ok' : c === 'received' ? 'new' : '') as 'ok' | 'danger' | 'new' | '';
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.orders')} image="/models/atelier-tailor.webp" lead={t('pages.ordersLead', { n: count ?? 0 })}>
        <a className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href={`/api/admin/export?${new URLSearchParams({ kind: 'orders', locale, ...(sp.status ? { status: sp.status } : {}), ...(at ? { at } : {}), ...(svc ? { svc } : {}) })}`}>{t('admin.exportCsv')}</a>
      </AdminHeader>
      <FilterForm className="card !shadow-none p-4 sm:p-5 mb-5 grid gap-3 sm:gap-4 grid-cols-2 md:grid-cols-3 2xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto] items-end">
        <div className="col-span-2 md:col-span-3 2xl:col-span-1"><label className="label" htmlFor="f-q">{t('common.search')}</label>
          <div className="relative"><Icon name="search" size={17} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-stone pointer-events-none" />
            <input id="f-q" name="q" type="search" defaultValue={term} placeholder={t('admin.searchOrders')} className="field !min-h-11 !ps-10" /></div></div>
        <div className="col-span-2 md:col-span-1"><label className="label" htmlFor="f-st">{t('common.status')}</label>
          <select id="f-st" name="status" defaultValue={sp.status ?? ''} className="field !min-h-11"><option value="">{t('admin.filterStatus')}</option>{st.map((x) => <option key={x.code} value={x.code}>{lt(x.name, locale)}</option>)}</select></div>
        <div><label className="label" htmlFor="f-at">{t('work.atelier')}</label>
          <select id="f-at" name="at" defaultValue={at} className="field !min-h-11"><option value="">{t('clients.filterAll')}</option>{ATELIERS.map((a) => <option key={a} value={a}>{t(`work.${a}`)}</option>)}</select></div>
        <div><label className="label" htmlFor="f-svc">{t('work.service')}</label>
          <select id="f-svc" name="svc" defaultValue={svc} className="field !min-h-11"><option value="">{t('work.allServices')}</option>{SERVICES.map((a) => <option key={a} value={a}>{t(`work.${a}`)}</option>)}</select></div>
        <div className="col-span-2 md:col-span-3 2xl:col-span-1 flex gap-2 md:justify-end">
          <button className="btn btn-primary btn-sm !min-h-11 flex-1 md:flex-none md:px-8">{t('common.filter')}</button>
          {(term || sp.status || at || svc) && <Link href="?" className="btn btn-ghost btn-sm !min-h-11 flex-1 md:flex-none md:px-8">{t('common.reset')}</Link>}
        </div>
      </FilterForm>
      {rows.length === 0 ? <div className="empty-state"><Icon name="orders" size={26} className="text-gold" /><p className="font-serif text-2xl">{t('pages.noOrders')}</p><p className="text-sm text-stone">{t('pages.noOrdersLead')}</p></div> : (
        <OrdersTable locale={locale} canDelete={can(v, 'employees.manage')} rows={rows.map((o) => {
          const rest = Math.max(0, o.total - (o.amount_paid - o.amount_refunded));
          return { id: o.id, number: o.order_number, customer: o.customer?.full_name ?? '—', contact: o.customer?.email ?? '', statusLabel: lt(st.find((x) => x.code === o.status)?.name, locale) || o.status, statusTone: tone(o.status),
            items: o.service === 'retouche' ? o.retouche_lines.length : o.items.length, placed: fmt(o.created_at),
            work: [isAtelier(o.atelier) ? t(`work.${o.atelier}`) : '', o.service === 'retouche' ? t('work.retouche') : `${t('work.costumeShort')}${o.make === 'handmade' || o.make === 'machine' ? ` · ${t(`work.${o.make}`)}` : ''}`].filter(Boolean).join(' · '), due: o.estimated_completion ? fmt(o.estimated_completion) : '—', total: formatMoney(o.total, locale), rest: rest > 0 ? formatMoney(rest, locale) : t('cash.settled'), restOpen: rest > 0 };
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
