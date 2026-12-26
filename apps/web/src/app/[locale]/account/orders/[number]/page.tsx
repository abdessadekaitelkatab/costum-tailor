import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatDate, formatMoney, lt, type MeasurementDefinition, type OrderStatus } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { ItemDetails, loadOrderItems, RetoucheLines, Timeline, WorkTags } from '@/components/order-parts';
import { Received } from '@/components/pay-amount';
import { LiveRefresh } from '@/components/live-refresh';
import { TryOnGallery } from '@/components/try-on-card';
import { ActionForm } from '@/components/forms';
import { requestAlteration } from '@/lib/actions/account';

export default async function OrderPage({ params }: { params: Promise<{ locale: string; number: string }> }) {
  const { locale, t } = await i18n(params);
  const { number } = await params;
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const { data: o } = await sb.from('orders').select('*').eq('order_number', number).eq('customer_id', v.id).maybeSingle();
  if (!o) notFound();
  const [items, { data: statuses }, { data: history }, { data: payments }, { data: invoices }, { data: alterations }, { data: defs }] = await Promise.all([
    loadOrderItems(sb, o.id), sb.from('order_statuses').select('*'), sb.from('production_status_history').select('to_status,created_at').eq('order_id', o.id).order('created_at'),
    sb.from('payments').select('*').eq('order_id', o.id).order('created_at'), sb.from('invoices').select('id,invoice_number,issued_at').eq('order_id', o.id),
    sb.from('alterations').select('*').eq('order_id', o.id).order('created_at'), sb.from('measurement_definitions').select('*'),
  ]);
  const net = o.amount_paid - o.amount_refunded;
  return (
    <div>
      <p className="eyebrow"><Link href={`/${locale}/account/orders`} className="link-u">{t('account.orders')}</Link></p>
      <h1 className="h-display text-4xl sm:text-5xl mt-2" dir="ltr">{o.order_number}</h1>
      <p className="text-stone mt-2">{t('account.orderPlaced', { date: formatDate(o.created_at, locale) })}{o.estimated_completion && ` · ${t('account.estimated')}: ${formatDate(o.estimated_completion, locale)}`}</p>
      <WorkTags order={o} locale={locale} className="mt-3" />
      <div className="grid xl:grid-cols-[minmax(0,1fr)_300px] gap-8 lg:gap-10 mt-6 lg:mt-10">
        <div className="space-y-6 min-w-0">
          {o.service === 'retouche' && <RetoucheLines lines={(o.retouche_lines ?? []) as { label: string; price: number }[]} locale={locale} />}
          {items.map((it) => <ItemDetails key={it.id} item={it} locale={locale} defs={(defs ?? []) as MeasurementDefinition[]} unit={v.unit_pref} />)}
          <TryOnGallery locale={locale} orderId={o.id} />
          <section className="card p-6">
            <h2 className="font-serif text-2xl">{t('account.alterations')}</h2>
            {alterations?.length ? <ul className="mt-4 space-y-2 text-sm">{alterations.map((a) => <li key={a.id} className="border-b hairline pb-2"><span className="badge me-2">{a.status}</span>{a.description}{a.response && <p className="text-stone mt-1">↳ {a.response}</p>}</li>)}</ul> : <p className="text-stone text-sm mt-2">{t('account.noAlterations')}</p>}
            {o.status !== 'cancelled' && (
              <ActionForm action={requestAlteration} submit={t('account.requestAlteration')} pendingLabel={t('common.saving')} className="mt-5" resetOnOk>
                <input type="hidden" name="locale" value={locale} /><input type="hidden" name="order_id" value={o.id} />
                <label className="label" htmlFor="alt">{t('account.alterationPh')}</label><textarea id="alt" name="description" required minLength={3} maxLength={4000} rows={3} className="field" />
              </ActionForm>
            )}
          </section>
        </div>
        <aside className="space-y-8 order-first xl:order-none">
          <LiveRefresh label={t('account.live')} />
          <section><h2 className="label">{t('status.timeline')}</h2><Timeline status={o.status} statuses={(statuses ?? []) as OrderStatus[]} history={history ?? []} locale={locale} /></section>
          <section className="card p-5 text-sm space-y-2">
            <div className="flex justify-between"><span>{t('common.total')}</span><span className="num">{formatMoney(o.total, locale)}</span></div>
            <div className="flex justify-between"><span>{t('checkout.deposit')}</span><span className="num">{formatMoney(o.deposit_required, locale)}</span></div>
            <div className="flex justify-between"><span>{t('account.paid')}</span><span className="num">{formatMoney(net, locale)}</span></div>
            <div className="flex justify-between font-medium border-t hairline pt-2"><span>{t('account.remaining')}</span><span className="num">{formatMoney(Math.max(0, o.total - net), locale)}</span></div>
            <p className="text-xs text-stone">{t('checkout.payment')}: {t(`payment.${o.payment_method}` as 'payment.in_store')}</p>
            {payments?.length ? <ul className="pt-2 border-t hairline">{payments.map((p) => <li key={p.id} className="flex justify-between text-xs py-1"><span>{formatDate(p.created_at, locale)} · {t(`admin.${p.kind === 'balance' ? 'balancePay' : p.kind}` as 'admin.deposit')}</span><span className="num text-end">{formatMoney(p.amount, locale)}<Received p={{ ...p, fx_rate: null }} /></span></li>)}</ul> : null}
            {invoices?.map((inv) => <a key={inv.id} href={`/api/invoices/${inv.id}`} target="_blank" rel="noopener" className="btn btn-ghost btn-sm w-full mt-2">{t('account.invoice')} {inv.invoice_number}</a>)}
          </section>
          <Link href={`/${locale}/appointments?order=${o.id}`} className="btn btn-primary w-full">{t('checkout.bookFitting')}</Link>
          {o.customer_notes && <section><h2 className="label">{t('checkout.notes')}</h2><p className="text-sm">{o.customer_notes}</p></section>}
          {o.delivery_address && <section><h2 className="label">{t('checkout.address')}</h2><p className="text-sm">{[o.delivery_address.recipient, o.delivery_address.line1, o.delivery_address.city].filter(Boolean).join(', ')}</p></section>}
          {lt(statuses?.find((s) => s.code === o.status)?.description, locale) && <p className="text-sm text-stone">{lt(statuses?.find((s) => s.code === o.status)?.description, locale)}</p>}
        </aside>
      </div>
    </div>
  );
}
