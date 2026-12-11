import Link from 'next/link';
import { formatDate, formatMoney, lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, Bars, Kpi, StatusBadge } from '@/components/admin-bits';

interface Stats {
  revenue: number; booked_value: number; orders: number; pending: number; in_production: number; completed: number; cancelled: number; customers: number; returning_customers: number;
  avg_order_value: number; cancellation_rate: number; alteration_rate: number; avg_production_days: number | null; by_status: Record<string, number>;
  monthly: { month: string; orders: number; value: number }[]; top_products: { name: LText; slug: string; qty: number; value: number }[]; top_fabrics: { sku: string; name: LText; qty: number }[];
}
const iso = (d: Date) => d.toISOString().slice(0, 10);

export default async function Dashboard({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const to = re.test(sp.to ?? '') ? sp.to! : iso(new Date());
  const from = re.test(sp.from ?? '') ? sp.from! : iso(new Date(Date.now() - 365 * 864e5));
  const [{ data: statuses }, { data: recent }, statsRes, { data: money_orders }] = await Promise.all([
    sb.from('order_statuses').select('code,name').order('sort'),
    can(v, 'orders.view_all') ? sb.from('orders').select('id,order_number,status,total,created_at,customer:profiles!orders_customer_id_fkey(full_name,email)').order('created_at', { ascending: false }).limit(8) : Promise.resolve({ data: [] }),
    can(v, 'analytics.view') ? sb.rpc('admin_stats', { p_from: from, p_to: to }) : Promise.resolve({ data: null }),
    can(v, 'payments.view') ? sb.from('orders').select('id,order_number,status,total,amount_paid,amount_refunded,created_at,due_at,customer:profiles!orders_customer_id_fkey(full_name),items:order_items(product_snapshot,fabric_snapshot)')
      .gte('created_at', from).lte('created_at', `${to}T23:59:59`).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(300) : Promise.resolve({ data: null }),
  ]);
  type MO = { id: string; order_number: string; status: string; total: number; amount_paid: number; amount_refunded: number; created_at: string; due_at: string | null; customer: { full_name: string | null } | null; items: { product_snapshot: { name: LText }; fabric_snapshot: { name?: LText; sku: string } }[] };
  const mo = (money_orders ?? []) as unknown as MO[];
  const short = (x: string) => formatDate(x, locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const paidOf = (o: MO) => Number(o.amount_paid) - Number(o.amount_refunded);
  const restOf = (o: MO) => Math.max(0, Number(o.total) - paidOf(o));
  const cash = { value: mo.reduce((a, o) => a + Number(o.total), 0), paid: mo.reduce((a, o) => a + paidOf(o), 0), rest: mo.reduce((a, o) => a + restOf(o), 0), delivered: mo.filter((o) => o.status === 'delivered').reduce((a, o) => a + Number(o.total), 0) };
  const s = statsRes.data as Stats | null;
  const money = (n: number) => formatMoney(n, locale);
  const pct = (n: number) => `${(n * 100).toLocaleString(locale, { maximumFractionDigits: 1 })} %`;
  const st = statuses ?? [];
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.dashboard')} action={{ href: `/${locale}/admin/customers/new`, label: `+ ${t('shop.newClient')}` }} />
      {s && (
        <>
          <form className="flex flex-wrap items-end gap-3 mb-6">
            <label className="text-sm">{t('admin.fromDate')}<input type="date" name="from" defaultValue={from} className="field !min-h-10 mt-1" /></label>
            <label className="text-sm">{t('admin.toDate')}<input type="date" name="to" defaultValue={to} className="field !min-h-10 mt-1" /></label>
            <button className="btn btn-ghost btn-sm">{t('admin.apply')}</button>
            <a href={`/api/admin/export?kind=orders&from=${from}&to=${to}`} className="btn btn-ghost btn-sm ms-auto">{t('admin.exportCsv')}</a>
          </form>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi label={t('admin.revenue')} value={money(s.revenue)} />
            <Kpi label={t('admin.totalOrders')} value={String(s.orders)} hint={`${t('admin.pending')}: ${s.pending} · ${t('admin.inProduction')}: ${s.in_production}`} />
            <Kpi label={t('admin.aov')} value={money(s.avg_order_value)} />
            <Kpi label={t('admin.customersCount')} value={String(s.customers)} hint={`${t('admin.returning')}: ${s.returning_customers}`} />
            <Kpi label={t('admin.completed')} value={String(s.completed)} />
            <Kpi label={t('admin.avgProduction')} value={s.avg_production_days != null ? `${s.avg_production_days} ${t('common.days')}` : '—'} />
            <Kpi label={t('admin.alterationRate')} value={pct(s.alteration_rate)} />
            <Kpi label={t('admin.cancellationRate')} value={pct(s.cancellation_rate)} />
          </div>
          <p className="text-xs text-stone mt-3">{t('admin.conversion')} : {t('admin.conversionNa')}</p>
          <div className="grid xl:grid-cols-2 gap-6 mt-8">
            <section className="card p-6"><h2 className="font-serif text-2xl mb-4">{t('admin.monthly')}</h2>
              {s.monthly.length ? <Bars rows={s.monthly.map((m) => ({ label: m.month, value: m.orders }))} format={(n) => String(n)} /> : <p className="text-stone text-sm">{t('admin.noStats')}</p>}</section>
            <section className="card p-6"><h2 className="font-serif text-2xl mb-4">{t('admin.byStatus')}</h2>
              {Object.keys(s.by_status).length ? <Bars rows={st.filter((x) => s.by_status[x.code]).map((x) => ({ label: lt(x.name, locale), value: s.by_status[x.code] }))} format={(n) => String(n)} /> : <p className="text-stone text-sm">{t('admin.noStats')}</p>}</section>
            <section className="card p-6"><h2 className="font-serif text-2xl mb-4">{t('admin.bestSellers')}</h2>
              {s.top_products.length ? <Bars rows={s.top_products.map((p) => ({ label: lt(p.name, locale), value: p.value }))} format={money} /> : <p className="text-stone text-sm">{t('admin.noStats')}</p>}</section>
            <section className="card p-6"><h2 className="font-serif text-2xl mb-4">{t('admin.topFabrics')}</h2>
              {s.top_fabrics.length ? <Bars rows={s.top_fabrics.map((f) => ({ label: `${lt(f.name, locale)} · ${f.sku}`, value: f.qty }))} format={(n) => String(n)} /> : <p className="text-stone text-sm">{t('admin.noStats')}</p>}</section>
          </div>
        </>
      )}
      {money_orders && (
        <section className="mt-10">
          <h2 className="font-serif text-2xl mb-1">{t('cash.title')}</h2>
          <p className="text-xs text-stone mb-4">{t('cash.lead', { from: formatDate(from, locale), to: formatDate(to, locale) })}</p>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi label={t('cash.value')} value={money(cash.value)} hint={t('cash.ordersN', { n: mo.length })} />
            <Kpi label={t('cash.paid')} value={money(cash.paid)} />
            <Kpi label={t('cash.rest')} value={money(cash.rest)} hint={t('cash.restHint')} />
            <Kpi label={t('cash.delivered')} value={money(cash.delivered)} />
          </div>
          {mo.length > 0 && <div className="overflow-x-auto card mt-6"><table className="table">
            <thead><tr><th>N°</th><th>{t('admin.customer')}</th><th>{t('common.status')}</th><th>{t('shop.dueAt')}</th><th className="!text-end">{t('common.total')}</th><th className="!text-end">{t('cash.paidCol')}</th><th className="!text-end">{t('cash.restCol')}</th></tr></thead>
            <tbody>{mo.map((o) => (
              <tr key={o.id}>
                <td className="whitespace-nowrap"><Link className="link-u font-medium" dir="ltr" href={`/${locale}/admin/orders/${o.id}`}>{o.order_number}</Link><span className="block text-xs text-stone">{short(o.created_at)}</span></td>
                <td className="min-w-[12rem]"><span className="font-medium">{o.customer?.full_name ?? '—'}</span><span className="block text-xs text-stone">{o.items.map((i) => `${lt(i.product_snapshot.name, locale)} · ${lt(i.fabric_snapshot.name, locale) || i.fabric_snapshot.sku}`).join(', ')}</span></td>
                <td><StatusBadge code={o.status} statuses={st} locale={locale} /></td>
                <td className="whitespace-nowrap">{o.due_at ? short(o.due_at) : '—'}</td>
                <td className="num">{money(o.total)}</td><td className="num">{money(paidOf(o))}</td><td className={`num font-medium ${restOf(o) > 0 ? 'text-danger' : 'text-ok'}`}>{restOf(o) > 0 ? money(restOf(o)) : t('cash.settled')}</td></tr>
            ))}</tbody>
            <tfoot><tr className="font-medium bg-ivory"><td colSpan={4}>{t('common.total')}</td><td className="num">{money(cash.value)}</td><td className="num">{money(cash.paid)}</td><td className="num">{money(cash.rest)}</td></tr></tfoot>
          </table></div>}
        </section>
      )}
      {(recent?.length ?? 0) > 0 && !money_orders && (
        <section className="mt-10">
          <h2 className="font-serif text-2xl mb-4">{t('admin.recent')}</h2>
          <div className="overflow-x-auto card"><table className="table">
            <thead><tr><th>N°</th><th>{t('admin.customer')}</th><th>{t('common.status')}</th><th>{t('admin.placed')}</th><th className="!text-end">{t('common.total')}</th></tr></thead>
            <tbody>{(recent as unknown as { id: string; order_number: string; status: string; total: number; created_at: string; customer: { full_name: string | null; email: string | null } | null }[]).map((o) => (
              <tr key={o.id}><td><Link className="link-u" dir="ltr" href={`/${locale}/admin/orders/${o.id}`}>{o.order_number}</Link></td><td>{o.customer?.full_name ?? o.customer?.email}</td><td><StatusBadge code={o.status} statuses={st} locale={locale} /></td><td>{formatDate(o.created_at, locale)}</td><td className="num">{money(o.total)}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}
