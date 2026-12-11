import Link from 'next/link';
import { formatDate, lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, StatusBadge } from '@/components/admin-bits';
import { Empty } from '@/components/ui';

type Task = { id: string; status: string; due_date: string | null; order: { id: string; order_number: string; status: string; estimated_completion: string | null; items: { product_snapshot: { name: LText }; fabric_snapshot: { sku: string } }[] } | null };

export default async function Workshop({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ all?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  // Workshop managers see every open order by default (shop orders have no task assigned); tailors see their tasks.
  const showAll = can(v, 'orders.view_all') && sp.all !== '0';
  const { data: statuses } = await sb.from('order_statuses').select('code,name').order('sort');
  let q = sb.from('production_tasks').select('id,status,due_date,order:orders(id,order_number,status,estimated_completion,items:order_items(product_snapshot,fabric_snapshot))').neq('status', 'done').order('due_date', { ascending: true, nullsFirst: false }).limit(200);
  if (!showAll) q = q.eq('assigned_to', v.id);
  const { data } = await q;
  const rows = ((data ?? []) as unknown as Task[]).filter((r) => r.order && !['delivered', 'cancelled'].includes(r.order.status));
  const today = new Date().toISOString().slice(0, 10);
  if (showAll) {
    const { data: od } = await sb.from('orders').select('id,order_number,status,created_at,fitting_at,due_at,estimated_completion,customer:profiles!orders_customer_id_fkey(full_name),items:order_items(product_snapshot,fabric_snapshot)')
      .not('status', 'in', '(delivered,cancelled)').order('created_at', { ascending: false }).limit(300);
    type O = { id: string; order_number: string; status: string; created_at: string; fitting_at: string | null; due_at: string | null; estimated_completion: string | null; customer: { full_name: string | null } | null; items: { product_snapshot: { name: LText }; fabric_snapshot: { sku: string; name?: LText } }[] };
    const orders = (od ?? []) as unknown as O[];
    const dt = (x: string) => formatDate(x, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });
    return (
      <div>
        <AdminHeader eyebrow={t('workshop.title')} title={t('workshop.allOrders')} image="/models/atelier-tailor.webp" lead={t('pages.workshopLead')} />
        <nav className="flex gap-2 mb-6">
          <Link href="?all=0" className="chip">{t('workshop.myOrders')}</Link>
          <Link href="?" className="chip is-on">{t('workshop.allOrders')} ({orders.length})</Link>
        </nav>
        {orders.length === 0 ? <Empty>{t('workshop.emptyAll')}</Empty> : (
          <ul className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{orders.map((o) => { const due = o.due_at ?? o.estimated_completion; const late = due && due.slice(0, 10) < today; return (
            <li key={o.id}>
              <Link href={`/${locale}/workshop/orders/${o.id}`} className="card kpi p-5 block hover:border-gold transition-colors h-full">
                <div className="flex justify-between items-start gap-2"><p className="font-serif text-2xl" dir="ltr">{o.order_number}</p><StatusBadge code={o.status} statuses={(statuses ?? []) as { code: string; name: LText }[]} locale={locale} /></div>
                <p className="text-sm font-medium mt-1">{o.customer?.full_name ?? '—'}</p>
                <ul className="text-sm mt-1">{o.items.map((i, k) => <li key={k}>{lt(i.product_snapshot.name, locale)} · <span className="text-stone">{lt(i.fabric_snapshot.name, locale) || i.fabric_snapshot.sku}</span></li>)}</ul>
                <p className="text-xs text-stone mt-3">{t('workshop.received')}: {dt(o.created_at)}</p>
                {o.fitting_at && <p className="text-xs text-stone">{t('shop.fittingAt')}: {dt(o.fitting_at)}</p>}
                <p className={`text-sm mt-1 ${late ? 'text-danger' : ''}`}>{t('shop.dueAt')}: {due ? dt(due) : '—'}</p>
              </Link>
            </li>); })}</ul>
        )}
      </div>
    );
  }
  return (
    <div>
      <AdminHeader eyebrow={t('workshop.title')} title={showAll ? t('workshop.allOrders') : t('workshop.myOrders')} image="/models/atelier-tape.webp" lead={t('pages.workshopLead')} />
      {can(v, 'orders.view_all') && (
        <nav className="flex gap-2 mb-6">
          <Link href="?all=0" className="chip is-on">{t('workshop.myOrders')}</Link>
          <Link href="?" className="chip">{t('workshop.allOrders')}</Link>
        </nav>
      )}
      {rows.length === 0 ? <Empty>{t('workshop.empty')}</Empty> : (
        <ul className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{rows.map((r) => { const o = r.order!; const late = r.due_date && r.due_date < today; return (
          <li key={r.id}>
            <Link href={`/${locale}/workshop/orders/${o.id}`} className="card kpi p-5 block hover:border-gold transition-colors h-full">
              <div className="flex justify-between items-start gap-2"><p className="font-serif text-2xl" dir="ltr">{o.order_number}</p><StatusBadge code={o.status} statuses={(statuses ?? []) as { code: string; name: LText }[]} locale={locale} /></div>
              <ul className="text-sm mt-2">{o.items.map((i, k) => <li key={k}>{lt(i.product_snapshot.name, locale)} · <span className="text-stone" dir="ltr">{i.fabric_snapshot.sku}</span></li>)}</ul>
              <p className={`text-sm mt-3 ${late ? 'text-danger' : 'text-stone'}`}>{t('workshop.deadline')}: {r.due_date ? formatDate(r.due_date, locale) : o.estimated_completion ? formatDate(o.estimated_completion, locale) : '—'} · {t(`workshop.${r.status as 'todo'}`)}</p>
            </Link>
          </li>); })}</ul>
      )}
    </div>
  );
}
