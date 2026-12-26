import Link from 'next/link';
import { ATELIERS, CLIENT_SOURCES, DUE_VIEWS, formatDate, formatMoney, isAtelier, lt, shopDay, type DueView, type LText } from '@ct/shared';
import { withDueView } from '@/lib/deadlines';
import { i18n } from '@/lib/i18n';
import { can, requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AreaChart, Bars, Figure, isLongFigure, Kpi, StatusBadge } from '@/components/admin-bits';
import { Icon } from '@/components/lux-icons';
import { SourceIcon } from '@/components/source-picker';
import { ChipNav } from '@/components/chip-nav';
import { NavForm } from '@/components/lux-ui';

interface Stats {
  revenue: number; booked_value: number; orders: number; pending: number; in_production: number; completed: number; cancelled: number; customers: number; returning_customers: number;
  avg_order_value: number; cancellation_rate: number; alteration_rate: number; avg_production_days: number | null; by_status: Record<string, number>;
  monthly: { month: string; orders: number; value: number }[]; by_service?: { costume: number; retouche: number; handmade: number; machine: number }; top_products: { name: LText; slug: string; qty: number; value: number }[]; top_fabrics: { sku: string; name: LText; qty: number }[];
}
const iso = (d: Date) => d.toISOString().slice(0, 10);
const PRESETS = ['30', '90', '365', 'ytd'] as const;
const STATUS_ICON: Record<string, string> = { received: 'bag', measurements_validated: 'check', in_production: 'scissors', fitting: 'hanger', alterations_required: 'scissors', ready: 'sparkle', shipped: 'external', delivered: 'check', cancelled: 'cancel' };

export default async function Dashboard({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; to?: string; p?: string; at?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const preset = PRESETS.includes(sp.p as never) ? sp.p! : (re.test(sp.from ?? '') ? 'custom' : '365');
  const now = new Date();
  const to = re.test(sp.to ?? '') && preset === 'custom' ? sp.to! : iso(now);
  const from = preset === 'custom' ? sp.from! : preset === 'ytd' ? `${now.getUTCFullYear()}-01-01` : iso(new Date(Date.now() - Number(preset) * 864e5));
  const span = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 864e5));
  const prevTo = iso(new Date(Date.parse(from) - 864e5));
  const prevFrom = iso(new Date(Date.parse(from) - (span + 1) * 864e5));
  const analytics = can(v, 'analytics.view');
  const at = isAtelier(sp.at) ? sp.at : '';
  const atQ = at ? `&at=${at}` : '';
  const [{ data: statuses }, { data: recent }, statsRes, prevRes, { data: money_orders }, { data: sources }] = await Promise.all([
    sb.from('order_statuses').select('code,name').order('sort'),
    can(v, 'orders.view_all') ? sb.from('orders').select('id,order_number,status,total,created_at,customer:profiles!orders_customer_id_fkey(full_name,email)').match(at ? { atelier: at } : {}).order('created_at', { ascending: false }).limit(6) : Promise.resolve({ data: [] }),
    analytics ? sb.rpc('admin_stats', { p_from: from, p_to: to, p_atelier: at || null }) : Promise.resolve({ data: null }),
    analytics ? sb.rpc('admin_stats', { p_from: prevFrom, p_to: prevTo, p_atelier: at || null }) : Promise.resolve({ data: null }),
    can(v, 'payments.view') ? sb.from('orders').select('id,order_number,status,total,amount_paid,amount_refunded,created_at,due_at,customer:profiles!orders_customer_id_fkey(full_name),items:order_items(product_snapshot,fabric_snapshot)')
      .gte('created_at', from).lte('created_at', `${to}T23:59:59`).neq('status', 'cancelled').match(at ? { atelier: at } : {}).order('created_at', { ascending: false }).limit(300) : Promise.resolve({ data: null }),
    can(v, 'customers.view') ? sb.from('profiles').select('acquisition_source').match(at ? { atelier: at } : {}).eq('role', 'customer').gte('created_at', from).lte('created_at', `${to}T23:59:59`).limit(2000) : Promise.resolve({ data: null }),
  ]);
  // deadlines to watch today (late, due today, this week, ready but not collected)
  const today = shopDay();
  const watch = can(v, 'orders.view_all') ? Object.fromEntries(await Promise.all(DUE_VIEWS.map(async (k) => {
    const { count } = await withDueView(sb.from('orders').select('id', { count: 'exact', head: true }).match(at ? { atelier: at } : {}), k, today);
    return [k, count ?? 0] as const;
  }))) as Record<DueView, number> : null;
  type MO = { id: string; order_number: string; status: string; total: number; amount_paid: number; amount_refunded: number; created_at: string; due_at: string | null; customer: { full_name: string | null } | null; items: { product_snapshot: { name: LText }; fabric_snapshot: { name?: LText; sku: string } }[] };
  const mo = (money_orders ?? []) as unknown as MO[];
  const short = (x: string) => formatDate(x, locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const paidOf = (o: MO) => Number(o.amount_paid) - Number(o.amount_refunded);
  const restOf = (o: MO) => Math.max(0, Number(o.total) - paidOf(o));
  const cash = { value: mo.reduce((a, o) => a + Number(o.total), 0), paid: mo.reduce((a, o) => a + paidOf(o), 0), rest: mo.reduce((a, o) => a + restOf(o), 0), delivered: mo.filter((o) => o.status === 'delivered').reduce((a, o) => a + Number(o.total), 0) };
  const s = statsRes.data as Stats | null;
  const ps = prevRes.data as Stats | null;
  const money = (n: number) => formatMoney(n, locale);
  // side by side amounts take the same size
  const cashFigures = [cash.value, cash.paid, cash.rest, cash.delivered].map(money);
  const topFigures = s ? [money(s.revenue), money(s.avg_order_value)] : [];
  const pct = (n: number) => `${(n * 100).toLocaleString(locale, { maximumFractionDigits: 1 })} %`;
  const st = statuses ?? [];

  // comparison with the previous period of the same length
  const delta = (cur: number | null | undefined, prev: number | null | undefined, lowerIsBetter = false, unit: 'pct' | 'days' | 'pts' = 'pct') => {
    if (cur == null || prev == null) return undefined;
    const vs = t('dash.vsPrev');
    if (unit === 'days' || unit === 'pts') {
      const d = cur - prev; const shown = unit === 'pts' ? `${(d * 100).toLocaleString(locale, { maximumFractionDigits: 1 })} pt` : `${d.toLocaleString(locale, { maximumFractionDigits: 1 })} ${t('dash.daysShort')}`;
      return { text: d === 0 ? `${t('dash.stable')} ${vs}` : `${d > 0 ? '+' : ''}${shown} ${vs}`, dir: d === 0 ? 'flat' as const : d > 0 ? 'up' as const : 'down' as const, good: d === 0 ? undefined : lowerIsBetter ? d < 0 : d > 0 };
    }
    if (!prev) return cur ? { text: `${t('dash.new')} ${vs}`, dir: 'up' as const, good: !lowerIsBetter } : { text: `${t('dash.stable')} ${vs}`, dir: 'flat' as const };
    const r = (cur - prev) / prev;
    return { text: `${r > 0 ? '+' : ''}${Math.round(r * 100)} % ${vs}`, dir: Math.abs(r) < 0.005 ? 'flat' as const : r > 0 ? 'up' as const : 'down' as const, good: lowerIsBetter ? r < 0 : r > 0 };
  };

  // monthly series without gaps (max. 12 months, ending at `to`)
  const months: string[] = [];
  { const end = new Date(`${to}T00:00:00Z`); const start = new Date(`${from}T00:00:00Z`); const n = Math.min(12, (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth() + 1);
    for (let i = n - 1; i >= 0; i--) { const d = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - i, 1)); months.push(d.toISOString().slice(0, 7)); } }
  const byMonth = new Map((s?.monthly ?? []).map((m) => [m.month, m]));
  const series = months.map((m) => ({ m, orders: byMonth.get(m)?.orders ?? 0, value: Number(byMonth.get(m)?.value ?? 0) }));
  const mLabel = (m: string, long = false) => formatDate(`${m}-01`, locale, long ? { month: 'long', year: 'numeric' } : { month: 'short' });

  const srcCount = new Map<string, number>();
  for (const r of (sources ?? []) as { acquisition_source: string | null }[]) srcCount.set(r.acquisition_source ?? '', (srcCount.get(r.acquisition_source ?? '') ?? 0) + 1);
  const srcRows = CLIENT_SOURCES.map((c) => ({ c, n: srcCount.get(c) ?? 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const srcMax = Math.max(1, ...srcRows.map((x) => x.n));
  const unknownSrc = srcCount.get('') ?? 0;

  const first = (v.full_name ?? '').split(/\s+/)[0] || '';
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Casablanca' }).format(now));
  const hello = hour < 18 ? t('dash.hello') : t('dash.evening');
  const periodLabel = { '30': t('dash.p30'), '90': t('dash.p90'), '365': t('dash.p365'), ytd: t('dash.pYtd'), custom: t('dash.pCustom') } as Record<string, string>;
  const panel = 'card p-6 sm:p-7';
  const h2 = 'font-serif text-[1.65rem] leading-tight flex items-center gap-3';

  return (
    <div>
      {/* Editorial hero */}
      <section className="page-hero mb-6 min-h-[260px] sm:min-h-[300px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/models/men-three-piece-black.webp" alt="" className="object-[center_22%] sm:object-[right_20%] sm:!w-[62%] sm:!start-auto" />
        <div className="relative p-6 sm:p-10 lg:p-12 flex flex-col justify-between gap-8 min-h-[260px] sm:min-h-[300px]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <p className="eyebrow">{t('admin.title')}</p>
              <h1 className="h-display hero text-ivory text-[2.3rem] sm:text-[3.6rem] lg:text-[4.2rem] mt-2">{t('admin.dashboard')}</h1>
              <p className="text-ivory/80 mt-3 text-[15px]">{hello}{first ? `, ${first}` : ''}. {t('dash.lead')}</p>
            </div>
            <ChipNav variant="dark" row label={t('dash.period')} className="!gap-1 w-full sm:w-auto rounded-full border border-ivory/25 bg-ink/40 backdrop-blur p-1 text-xs [&>a]:flex-1 sm:[&>a]:flex-none [&>a]:text-center"
              before={<Icon name="calendar" size={16} className="hidden sm:block text-gold-soft ms-2 me-1" />}
              items={PRESETS.map((p) => ({ key: p, href: `?p=${p}${atQ}`, label: periodLabel[p], on: preset === p }))} />
          </div>
          <ChipNav variant="dark" row label={t('work.atelier')} className="!gap-1 self-start -mt-4 w-full sm:w-auto rounded-full border border-ivory/25 bg-ink/40 backdrop-blur p-1 text-xs [&>a]:flex-1 sm:[&>a]:flex-none [&>a]:text-center"
            before={<Icon name="pin" size={16} className="hidden sm:block text-gold-soft ms-2 me-1" />}
            items={[['', t('work.allAteliers')] as const, ...ATELIERS.map((a) => [a, t(`work.${a}`)] as const)].map(([k, label]) => ({ key: k || 'all',
              href: `?${new URLSearchParams({ ...(preset === 'custom' ? { p: 'custom', from, to } : { p: preset }), ...(k ? { at: k } : {}) })}`, label, on: at === k }))} />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {can(v, 'measurements.manage') && <Link href={`/${locale}/admin/customers/new`} className="btn btn-gold btn-sm col-span-2 sm:col-auto"><Icon name="plus" size={15} strokeWidth={1.8} />{t('shop.newClient')}</Link>}
            {can(v, 'orders.view_all') && <Link href={`/${locale}/admin/orders`} className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold">{t('admin.orders')}<Icon name="arrow" size={14} /></Link>}
            {can(v, 'workshop.access') && <Link href={`/${locale}/workshop`} className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold">{t('nav.workshop')}</Link>}
            <span className="col-span-2 text-ivory/60 text-xs ms-1 mt-1 sm:mt-0">{t('dash.period')} : {short(from)} – {short(to)}</span>
          </div>
        </div>
      </section>

      {watch && (
        <section className="mb-6" aria-labelledby="watch-h">
          <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
            <div><h2 id="watch-h" className="font-serif text-[1.65rem] leading-tight">{t('due.watch')}</h2><p className="text-sm text-stone">{t('due.watchLead')}</p></div>
            <Link href={`/${locale}/admin/planning${at ? `?at=${at}` : ''}`} className="btn btn-ghost btn-sm"><Icon name="calendar" size={15} />{t('due.planning')}</Link>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {DUE_VIEWS.map((k) => {
              const n = watch[k], alarm = n > 0 && (k === 'late' || k === 'ready');
              return (
                <Link key={k} href={`/${locale}/admin/orders?d=${k}${atQ}`} className={`card p-4 sm:p-5 flex items-center justify-between gap-3 hover:border-gold transition ${alarm && k === 'late' ? '!border-danger/50' : ''}`}>
                  <span className="text-[13px] sm:text-sm leading-snug min-w-0">{t(`due.${k}`)}</span>
                  <span className={`num font-light text-3xl ${alarm ? (k === 'late' ? 'text-danger' : 'text-gold-dark') : n ? 'text-ink' : 'text-stone'}`}>{n}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {preset === 'custom' || analytics ? (
        <details className="mb-6 group" open={preset === 'custom'}>
          <summary className="text-xs uppercase tracking-[0.16em] text-stone cursor-pointer hover:text-ink inline-flex items-center gap-2"><Icon name="calendar" size={15} />{t('dash.customRange')}</summary>
          <NavForm className="flex flex-wrap items-end gap-3 mt-3">
            <label className="text-xs text-stone">{t('admin.fromDate')}<input type="date" name="from" defaultValue={from} className="field !min-h-10 mt-1" /></label>
            <label className="text-xs text-stone">{t('admin.toDate')}<input type="date" name="to" defaultValue={to} className="field !min-h-10 mt-1" /></label>
            <input type="hidden" name="p" value="custom" />
            {at && <input type="hidden" name="at" value={at} />}
            <button className="btn btn-primary btn-sm">{t('admin.apply')}</button>
            <a href={`/api/admin/export?kind=orders&from=${from}&to=${to}&locale=${locale}${atQ}`} className="btn btn-ghost btn-sm">{t('admin.exportCsv')}</a>
          </NavForm>
        </details>
      ) : null}

      {s && (
        <>
          <div className="grid grid-flow-dense grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            <Kpi icon="crown" label={t('admin.revenue')} value={money(s.revenue)} group={topFigures} delta={delta(s.revenue, ps?.revenue)} spark={series.map((x) => x.value)} />
            <Kpi icon="bag" label={t('admin.totalOrders')} value={String(s.orders)} group={topFigures} delta={delta(s.orders, ps?.orders)} spark={series.map((x) => x.orders)} hint={`${t('admin.pending')} ${s.pending} · ${t('admin.inProduction')} ${s.in_production}`} />
            <Kpi icon="hanger" label={t('admin.aov')} value={money(s.avg_order_value)} group={topFigures} delta={delta(s.avg_order_value, ps?.avg_order_value)} />
            <Kpi icon="users" label={t('admin.customersCount')} value={String(s.customers)} group={topFigures} delta={delta(s.customers, ps?.customers)} hint={`${t('admin.returning')} : ${s.returning_customers}`} />
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mt-3 sm:mt-4">
            <Kpi icon="check" label={t('admin.completed')} value={String(s.completed)} delta={delta(s.completed, ps?.completed)} />
            <Kpi icon="clock" label={t('admin.avgProduction')} value={s.avg_production_days != null ? `${s.avg_production_days} ${t('common.days')}` : '—'} delta={s.avg_production_days != null && ps?.avg_production_days != null ? delta(s.avg_production_days, ps.avg_production_days, true, 'days') : undefined} />
            <Kpi icon="scissors" label={t('admin.alterationRate')} value={pct(s.alteration_rate)} ring={s.alteration_rate} delta={delta(s.alteration_rate, ps?.alteration_rate, true, 'pts')} />
            <Kpi icon="cancel" label={t('admin.cancellationRate')} value={pct(s.cancellation_rate)} ring={s.cancellation_rate} delta={delta(s.cancellation_rate, ps?.cancellation_rate, true, 'pts')} />
          </div>

          <div className="grid xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-5 mt-6">
            <section className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><h2 className={h2}><Icon name="chart" size={22} className="text-gold-dark" />{t('dash.revenueByMonth')}</h2>
                <span className="text-xs text-stone">{t('dash.ordersInPeriod', { n: s.orders })}</span></div>
              {series.some((x) => x.value > 0) ? <AreaChart points={series.map((x) => ({ label: mLabel(x.m), full: mLabel(x.m, true), value: x.value, display: `${money(x.value)} · ${x.orders} cmd` }))} />
                : <Empty text={t('admin.noStats')} />}
            </section>
            <section className={panel}>
              <h2 className={`${h2} mb-5`}><Icon name="orders" size={22} className="text-gold-dark" />{t('admin.byStatus')}</h2>
              {Object.keys(s.by_status).length ? (
                <ul className="space-y-3.5">{st.filter((x) => s.by_status[x.code]).map((x) => { const n = s.by_status[x.code]!; const mx = Math.max(...Object.values(s.by_status)); return (
                  <li key={x.code}><Link href={`/${locale}/admin/orders?status=${x.code}`} className="grid grid-cols-[28px_minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm group">
                    <span className="inline-flex w-7 h-7 rounded-full bg-[#F1EADF] items-center justify-center text-ink"><Icon name={STATUS_ICON[x.code] ?? 'sparkle'} size={15} /></span>
                    <span className="truncate group-hover:underline underline-offset-4">{lt(x.name, locale)}</span>
                    <span className="h-1.5 bg-[#EFE8DC] rounded-full overflow-hidden"><span className="block h-full rounded-full bg-ink" style={{ width: `${(n / mx) * 100}%` }} /></span>
                    <span className="tabular-nums font-medium w-6 text-end">{n}</span></Link></li>); })}</ul>
              ) : <Empty text={t('admin.noStats')} />}
              {can(v, 'orders.view_all') && <Link href={`/${locale}/admin/orders`} className="btn btn-ghost btn-sm w-full mt-6">{t('dash.allOrders')}<Icon name="arrow" size={14} /></Link>}
            </section>
          </div>
        </>
      )}

      {money_orders && (
        <section className={`${panel} mt-5`}>
          <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className={h2}><Icon name="wallet" size={22} className="text-gold-dark" />{t('dash.sales')}</h2>
            <p className="text-xs text-stone mt-1">{t('cash.lead', { from: formatDate(from, locale), to: formatDate(to, locale) })}</p></div>
            <span className="text-xs text-stone">{t('dash.collected')} <b className="text-ink font-semibold">{cash.value ? Math.round((cash.paid / cash.value) * 100) : 0} %</b></span></div>
          <div className="h-1.5 rounded-full bg-[#EFE8DC] overflow-hidden mt-4"><div className="h-full rounded-full bg-gradient-to-r from-[#9C7F52] to-gold" style={{ width: `${cash.value ? Math.min(100, (cash.paid / cash.value) * 100) : 0}%` }} /></div>
          <dl className={`grid ${cashFigures.some(isLongFigure) ? 'sm:grid-cols-2' : 'grid-cols-2'} lg:grid-cols-4 gap-px bg-line rounded-lg overflow-hidden mt-5`}>
            {[[t('cash.value'), money(cash.value), t('cash.ordersN', { n: mo.length })], [t('cash.paid'), money(cash.paid), ''], [t('cash.rest'), money(cash.rest), t('cash.restHint')], [t('cash.delivered'), money(cash.delivered), '']].map(([k, val, hint]) => (
              <div key={k} className="bg-[#FFFEFC] p-4"><dt className="text-xs text-stone">{k}</dt><dd className="mt-1 [--fig-max:1.5rem]"><Figure value={val!} group={cashFigures} className="font-serif tabular-nums" /></dd>{hint && <dd className="text-[11px] text-stone mt-0.5">{hint}</dd>}</div>
            ))}
          </dl>
          {mo.length > 0 && (
            <details className="mt-5">
              <summary className="text-xs uppercase tracking-[0.16em] text-gold-dark cursor-pointer">{t('dash.detailByOrder')} ({mo.length})</summary>
              <div className="mt-3 max-h-[480px] overflow-auto rounded-lg border border-line"><table className="table">
                <thead><tr><th>N°</th><th>{t('admin.customer')}</th><th>{t('common.status')}</th><th>{t('shop.dueAt')}</th><th className="!text-end">{t('common.total')}</th><th className="!text-end">{t('cash.paidCol')}</th><th className="!text-end">{t('cash.restCol')}</th></tr></thead>
                <tbody>{mo.map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap"><Link className="link-u font-medium" dir="ltr" href={`/${locale}/admin/orders/${o.id}`}>{o.order_number}</Link><span className="block text-xs text-stone">{short(o.created_at)}</span></td>
                    <td className="min-w-[12rem]"><span className="font-medium">{o.customer?.full_name ?? '—'}</span><span className="block text-xs text-stone">{o.items.map((i) => `${lt(i.product_snapshot.name, locale)} · ${lt(i.fabric_snapshot.name, locale) || i.fabric_snapshot.sku}`).join(', ')}</span></td>
                    <td><StatusBadge code={o.status} statuses={st} locale={locale} /></td>
                    <td className="whitespace-nowrap">{o.due_at ? short(o.due_at) : '—'}</td>
                    <td className="num">{money(o.total)}</td><td className="num">{money(paidOf(o))}</td><td className={`num font-medium ${restOf(o) > 0 ? 'text-danger' : 'text-ok'}`}>{restOf(o) > 0 ? money(restOf(o)) : t('cash.settled')}</td></tr>
                ))}</tbody>
                <tfoot><tr className="font-medium bg-[#FBF8F3]"><td colSpan={4}>{t('common.total')}</td><td className="num">{money(cash.value)}</td><td className="num">{money(cash.paid)}</td><td className="num">{money(cash.rest)}</td></tr></tfoot>
              </table></div>
            </details>
          )}
        </section>
      )}

      <div className="grid xl:grid-cols-3 gap-5 mt-5">
        {(recent?.length ?? 0) > 0 && (
          <section className={`${panel} xl:col-span-2 !p-0 overflow-hidden`}>
            <div className="flex items-center justify-between px-4 sm:px-7 pt-5 sm:pt-6 pb-4"><h2 className={h2}><Icon name="clock" size={22} className="text-gold-dark" />{t('admin.recent')}</h2>
              <Link href={`/${locale}/admin/orders`} className="text-xs uppercase tracking-[0.14em] text-gold-dark link-u">{t('shell.seeAll')}</Link></div>
            <table className="table">
              <thead><tr><th>N°</th><th>{t('admin.customer')}</th><th>{t('common.status')}</th><th className="hidden sm:table-cell">{t('admin.placed')}</th><th className="!text-end">{t('common.total')}</th></tr></thead>
              <tbody>{(recent as unknown as { id: string; order_number: string; status: string; total: number; created_at: string; customer: { full_name: string | null; email: string | null } | null }[]).map((o) => (
                <tr key={o.id}><td className="whitespace-nowrap"><Link className="link-u font-medium" dir="ltr" href={`/${locale}/admin/orders/${o.id}`}>{o.order_number}</Link></td><td className="max-w-[14rem] truncate">{o.customer?.full_name ?? o.customer?.email}</td><td><StatusBadge code={o.status} statuses={st} locale={locale} /></td><td className="hidden sm:table-cell whitespace-nowrap">{short(o.created_at)}</td><td className="num">{money(o.total)}</td></tr>
              ))}</tbody>
            </table>
          </section>
        )}
        {s && (
          <section className={panel}>
            <h2 className={`${h2} mb-5`}><Icon name="crown" size={22} className="text-gold-dark" />{t('admin.bestSellers')}</h2>
            {s.top_products.length ? (
              <ol className="space-y-4">{s.top_products.slice(0, 5).map((p, i) => (
                <li key={p.slug} className="flex items-center gap-3">
                  <span className="font-serif text-2xl w-6 text-gold-dark">{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium truncate">{lt(p.name, locale)}</span><span className="block text-xs text-stone">{p.qty} × · {money(p.value)}</span></span>
                </li>))}</ol>
            ) : <Empty text={t('admin.noStats')} />}
          </section>
        )}
        {s?.by_service && (
          <section className={panel}>
            <h2 className={`${h2} mb-1`}><Icon name="suit" size={22} className="text-gold-dark" />{t('work.byService')}</h2>
            <p className="text-xs text-stone mb-5">{t('work.byServiceLead')}{at ? ` · ${t('work.atelier')} ${t(`work.${at}`)}` : ''}</p>
            <ul className="space-y-4 text-sm">
              {([['costume', 'suit', s.by_service.costume, t('work.suitsMade', { m: s.by_service.machine, h: s.by_service.handmade })], ['retouche', 'scissors', s.by_service.retouche, '']] as const).map(([k, ic, n, sub]) => {
                const max = Math.max(1, s.by_service!.costume, s.by_service!.retouche);
                return (
                  <li key={k}>
                    <div className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-3"><Icon name={ic} size={18} className="text-gold-dark" /><span className="font-medium">{t(`work.${k}`)}</span><span className="tabular-nums font-medium">{n}</span></div>
                    <span className="block h-1.5 bg-[#EFE8DC] rounded-full overflow-hidden mt-2 ms-[34px]"><span className="block h-full rounded-full bg-gradient-to-r from-[#9C7F52] to-gold" style={{ width: `${(n / max) * 100}%` }} /></span>
                    {sub && <span className="block text-xs text-stone mt-1.5 ms-[34px]">{sub}</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {sources && (
          <section className={panel}>
            <h2 className={`${h2} mb-1`}><Icon name="globe" size={22} className="text-gold-dark" />{t('source.dashTitle')}</h2>
            <p className="text-xs text-stone mb-5">{t('source.dashLead')}</p>
            {srcRows.length ? (
              <ul className="space-y-3">{srcRows.map(({ c, n }) => (
                <li key={c} className="grid grid-cols-[22px_minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="text-gold-dark"><SourceIcon code={c} /></span><span className="truncate">{t(`source.${c}`)}</span>
                  <span className="h-1.5 bg-[#EFE8DC] rounded-full overflow-hidden"><span className="block h-full rounded-full bg-gradient-to-r from-[#9C7F52] to-gold" style={{ width: `${(n / srcMax) * 100}%` }} /></span>
                  <span className="tabular-nums font-medium">{n}</span></li>))}</ul>
            ) : <Empty text={t('source.none')} />}
            {unknownSrc > 0 && <p className="text-xs text-stone mt-4">{t('source.unknown', { n: unknownSrc })}</p>}
          </section>
        )}
        {s && s.top_fabrics.length > 0 && (
          <section className={panel}>
            <h2 className={`${h2} mb-5`}><Icon name="fabrics" size={22} className="text-gold-dark" />{t('admin.topFabrics')}</h2>
            <Bars rows={s.top_fabrics.map((f) => ({ label: `${lt(f.name, locale)} · ${f.sku}`, value: f.qty }))} format={(n) => String(n)} />
          </section>
        )}
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="empty-state !py-10"><Icon name="sparkle" size={22} className="text-gold" /><p className="text-sm text-stone">{text}</p></div>;
}
