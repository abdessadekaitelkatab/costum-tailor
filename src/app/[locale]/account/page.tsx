import Link from 'next/link';
import { formatDate, formatMoney, lt, MAIN_PATH, progressIndex, type OrderStatus } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { Empty } from '@/components/ui';
import { ActionForm } from '@/components/forms';
import { claimWalkInRecord } from '@/lib/actions/account';

import { LiveRefresh } from '@/components/live-refresh';
export default async function AccountHome({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ denied?: string; code?: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await requireViewer(locale);
  const { denied, code } = await searchParams;
  const sb = (await supabaseServer())!;
  const [{ data: orders }, { data: statuses }, { count: unread }, { count: profiles }] = await Promise.all([
    sb.from('orders').select('id,order_number,status,total,amount_paid,created_at,estimated_completion').eq('customer_id', v.id).order('created_at', { ascending: false }).limit(5),
    sb.from('order_statuses').select('*'),
    sb.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null),
    sb.from('measurement_profiles').select('id', { count: 'exact', head: true }),
  ]);
  const st = new Map((statuses as OrderStatus[] ?? []).map((s) => [s.code, s]));
  return (
    <div>
      {denied && <p className="mb-6 border border-gold/60 bg-gold/10 px-4 py-3 text-sm">{t('admin.noAccess')}</p>}
      <LiveRefresh label={t('account.live')} />
      <h1 className="h-display text-4xl sm:text-5xl page-head !mb-0">{t('account.welcome', { name: (v.full_name ?? '').split(' ')[0] || '' })}</h1>
      <div className="grid grid-cols-3 gap-2 sm:gap-4 mt-6 sm:mt-8">
        <Link href={`/${locale}/account/orders`} className="card kpi p-3 sm:p-5 min-w-0"><p className="label !text-[0.6rem] !tracking-[0.03em] sm:!text-xs sm:!tracking-[.12em] leading-tight [overflow-wrap:anywhere]">{t('account.orders')}</p><p className="font-serif text-3xl sm:text-4xl">{orders?.length ?? 0}</p></Link>
        <Link href={`/${locale}/account/measurements`} className="card kpi p-3 sm:p-5 min-w-0"><p className="label !text-[0.6rem] !tracking-[0.03em] sm:!text-xs sm:!tracking-[.12em] leading-tight [overflow-wrap:anywhere]">{t('account.measurements')}</p><p className="font-serif text-3xl sm:text-4xl">{profiles ?? 0}</p></Link>
        <Link href={`/${locale}/account/notifications`} className="card kpi p-3 sm:p-5 min-w-0"><p className="label !text-[0.6rem] !tracking-[0.03em] sm:!text-xs sm:!tracking-[.12em] leading-tight [overflow-wrap:anywhere]">{t('account.notifications')}</p><p className="font-serif text-3xl sm:text-4xl">{unread ?? 0}</p></Link>
      </div>
      <h2 className="font-serif text-2xl sm:text-3xl mt-8 sm:mt-12 mb-4">{t('account.orders')}</h2>
      {orders?.length ? (
        <ul className="space-y-3">{orders.map((o) => { const at = progressIndex(o.status); const pct = o.status === 'cancelled' ? 0 : Math.round(((at + 1) / MAIN_PATH.length) * 100); return (
          <li key={o.id} className="card p-4 sm:p-5">
            <div className="flex flex-wrap gap-3 justify-between items-start">
              <span><span className="font-medium" dir="ltr">{o.order_number}</span><span className="block text-xs text-stone">{t('account.orderPlaced', { date: formatDate(o.created_at, locale) })}</span></span>
              <span className="badge">{lt(st.get(o.status)?.name, locale)}</span>
            </div>
            <div className="h-1.5 bg-line mt-4" aria-hidden><div className="h-1.5 bg-gold" style={{ width: `${pct}%` }} /></div>
            <div className="flex flex-wrap gap-3 justify-between items-center mt-4">
              <span className="num">{formatMoney(o.total, locale)}</span>
              <Link href={`/${locale}/account/orders/${o.order_number}`} className="btn btn-primary btn-sm">{t('account.trackOrder')} →</Link>
            </div>
          </li>); })}</ul>
      ) : <Empty><p>{t('account.noOrders')}</p></Empty>}
      {v.role === 'customer' && (
        <section id="link" className="card p-5 sm:p-6 mt-8 sm:mt-10 max-w-xl">
          <h2 className="font-serif text-2xl">{t('shop.linkTitle')}</h2>
          <p className="text-sm text-stone mt-2">{t('shop.linkLead')}</p>
          <ActionForm action={claimWalkInRecord} submit={t('shop.linkSubmit')} pendingLabel={t('common.saving')} className="mt-4">
            <input type="hidden" name="locale" value={locale} />
            <label className="label" htmlFor="code">{t('shop.linkCode')}</label>
            <input id="code" name="code" required maxLength={20} defaultValue={(code ?? '').slice(0, 20)} className="field max-w-xs uppercase tracking-[0.2em]" dir="ltr" autoComplete="off" />
          </ActionForm>
        </section>
      )}
    </div>
  );
}
