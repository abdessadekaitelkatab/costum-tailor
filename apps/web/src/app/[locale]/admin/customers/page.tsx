import Link from 'next/link';
import { formatDate } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { Empty } from '@/components/ui';

export default async function AdminCustomers({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string }> }) {
  const { locale, t } = await i18n(params);
  const { q = '' } = await searchParams;
  const v = await requirePermission(locale, 'customers.view');
  const sb = (await supabaseServer())!;
  const term = q.trim().slice(0, 60).replace(/[%,()]/g, ' ');
  let query = sb.from('profiles').select('id,full_name,email,phone,created_at,is_walk_in,orders:orders!orders_customer_id_fkey(id),mp:measurement_profiles!measurement_profiles_user_id_fkey(id)').eq('role', 'customer').order('created_at', { ascending: false }).limit(100);
  if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  const { data } = await query;
  const rows = (data ?? []) as unknown as { id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string; is_walk_in: boolean; orders: { id: string }[]; mp: { id: string }[] }[];
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4"><AdminHeader eyebrow={t('admin.title')} title={t('admin.customers')} />
        {can(v, 'measurements.manage') && <Link className="btn btn-primary btn-sm mb-8" href={`/${locale}/admin/customers/new`}>+ {t('shop.newClient')}</Link>}</div>
      <form className="flex gap-3 mb-6"><input name="q" defaultValue={q} placeholder={`${t('common.name')}, ${t('common.email')}, ${t('common.phone')}`} className="field !min-h-10 max-w-sm" aria-label={t('common.search')} /><button className="btn btn-ghost btn-sm">{t('common.search')}</button>
        <a className="btn btn-ghost btn-sm ms-auto" href="/api/admin/export?kind=customers">{t('admin.exportCsv')}</a></form>
      {rows.length === 0 ? <Empty>{t('common.empty')}</Empty> : (
        <div className="overflow-x-auto card"><table className="table">
          <thead><tr><th>{t('common.name')}</th><th>{t('common.email')}</th><th>{t('common.phone')}</th><th>{t('admin.totalOrders')}</th><th>{t('measure.profiles')}</th><th>{t('common.date')}</th></tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id}><td><Link className="link-u font-medium" href={`/${locale}/admin/customers/${c.id}`}>{c.full_name ?? '—'}</Link>{c.is_walk_in && <span className="badge ms-2">{t('shop.walkIn')}</span>}</td><td dir="ltr" className="!text-start">{c.email ?? '—'}</td><td dir="ltr" className="!text-start">{c.phone ?? '—'}</td><td>{c.orders.length}</td><td>{c.mp.length}</td><td>{formatDate(c.created_at, locale)}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
