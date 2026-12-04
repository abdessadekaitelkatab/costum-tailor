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
  const showAll = sp.all === '1' && can(v, 'orders.view_all');
  const { data: statuses } = await sb.from('order_statuses').select('code,name').order('sort');
  let q = sb.from('production_tasks').select('id,status,due_date,order:orders(id,order_number,status,estimated_completion,items:order_items(product_snapshot,fabric_snapshot))').neq('status', 'done').order('due_date', { ascending: true, nullsFirst: false }).limit(200);
  if (!showAll) q = q.eq('assigned_to', v.id);
  const { data } = await q;
  const rows = ((data ?? []) as unknown as Task[]).filter((r) => r.order && !['delivered', 'cancelled'].includes(r.order.status));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <AdminHeader eyebrow={t('workshop.title')} title={showAll ? t('workshop.allOrders') : t('workshop.myOrders')} />
      {can(v, 'orders.view_all') && (
        <nav className="flex gap-2 mb-6">
          <Link href="?" className={`btn btn-sm ${showAll ? 'btn-ghost' : 'btn-primary'}`}>{t('workshop.myOrders')}</Link>
          <Link href="?all=1" className={`btn btn-sm ${showAll ? 'btn-primary' : 'btn-ghost'}`}>{t('workshop.allOrders')}</Link>
        </nav>
      )}
      {rows.length === 0 ? <Empty>{t('workshop.empty')}</Empty> : (
        <ul className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{rows.map((r) => { const o = r.order!; const late = r.due_date && r.due_date < today; return (
          <li key={r.id}>
            <Link href={`/${locale}/workshop/orders/${o.id}`} className="card p-5 block hover:border-ink transition-colors">
              <div className="flex justify-between items-start gap-2"><p className="font-serif text-2xl" dir="ltr">{o.order_number}</p><StatusBadge code={o.status} statuses={(statuses ?? []) as { code: string; name: LText }[]} locale={locale} /></div>
              <ul className="text-sm mt-2">{o.items.map((i, k) => <li key={k}>{lt(i.product_snapshot.name, locale)} · <span className="text-stone" dir="ltr">{i.fabric_snapshot.sku}</span></li>)}</ul>
              <p className={`text-sm mt-3 ${late ? 'text-danger' : 'text-stone'}`}>{t('workshop.deadline')}: {r.due_date ? formatDate(r.due_date, locale) : o.estimated_completion ? formatDate(o.estimated_completion, locale) : '—'} · {t(`workshop.${r.status as 'todo'}`)}</p>
            </Link>
          </li>); })}</ul>
      )}
    </div>
  );
}
