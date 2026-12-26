import Link from 'next/link';
import { formatDate, formatMoney, lt, type OrderStatus } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { Empty } from '@/components/ui';

export default async function Orders({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const [{ data: orders }, { data: statuses }] = await Promise.all([
    sb.from('orders').select('id,order_number,status,total,amount_paid,amount_refunded,created_at,estimated_completion,service,retouche_lines, items:order_items(product_snapshot,quantity)').eq('customer_id', v.id).order('created_at', { ascending: false }),
    sb.from('order_statuses').select('*'),
  ]);
  const st = new Map((statuses as OrderStatus[] ?? []).map((s) => [s.code, s]));
  return (
    <div>
      <h1 className="h-display text-4xl sm:text-5xl mb-8">{t('account.orders')}</h1>
      {orders?.length ? (
        <div className="overflow-x-auto"><table className="table"><thead><tr><th>N°</th><th>{t('admin.items')}</th><th>{t('common.status')}</th><th className="num">{t('common.total')}</th><th className="num">{t('account.remaining')}</th></tr></thead><tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td><Link className="underline" href={`/${locale}/account/orders/${o.order_number}`} dir="ltr">{o.order_number}</Link><div className="text-xs text-stone">{formatDate(o.created_at, locale)}</div></td>
              <td>{o.service === 'retouche' ? `${t('work.retouche')} : ${((o.retouche_lines ?? []) as { label: string }[]).map((l) => l.label).join(', ')}` : (o.items as { product_snapshot: { name: Record<string, string> }; quantity: number }[]).map((i) => `${lt(i.product_snapshot.name, locale)} ×${i.quantity}`).join(', ')}</td>
              <td><span className="badge">{lt(st.get(o.status)?.name, locale)}</span></td>
              <td className="num">{formatMoney(o.total, locale)}</td>
              <td className="num">{formatMoney(Math.max(0, o.total - (o.amount_paid - o.amount_refunded)), locale)}</td>
            </tr>
          ))}
        </tbody></table></div>
      ) : <Empty><p>{t('account.noOrders')}</p><Link href={`/${locale}/account#link`} className="btn btn-primary mt-6">{t('shop.linkSubmit')}</Link></Empty>}
    </div>
  );
}
