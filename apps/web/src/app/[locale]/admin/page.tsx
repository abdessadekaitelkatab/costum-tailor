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
  const [{ data: statuses }, { data: recent }, statsRes] = await Promise.all([
    sb.from('order_statuses').select('code,name').order('sort'),
    can(v, 'orders.view_all') ? sb.from('orders').select('id,order_number,status,total,created_at,customer:profiles!orders_customer_id_fkey(full_name,email)').order('created_at', { ascending: false }).limit(8) : Promise.resolve({ data: [] }),
    can(v, 'analytics.view') ? sb.rpc('admin_stats', { p_from: from, p_to: to }) : Promise.resolve({ data: null }),
  ]);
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
      {(recent?.length ?? 0) > 0 && (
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
