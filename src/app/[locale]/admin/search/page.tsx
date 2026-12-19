import Link from 'next/link';
import { formatDate, formatMoney, lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, StatusBadge } from '@/components/admin-bits';
import { Icon } from '@/components/lux-icons';
import { NavForm } from '@/components/lux-ui';

/** Global search from the top bar: clients (name, e-mail, phone), orders (number or client) and fabrics. */
export default async function Search({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const q = ((await searchParams).q ?? '').trim().slice(0, 60);
  const safe = q.replace(/[%,()]/g, ' ');
  const go = q.length >= 2;
  const [{ data: people }, { data: statuses }, { data: fabrics }] = await Promise.all([
    go && can(v, 'customers.view') ? sb.from('profiles').select('id,full_name,email,phone,is_walk_in').eq('role', 'customer').or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%`).limit(20) : Promise.resolve({ data: [] }),
    sb.from('order_statuses').select('code,name'),
    go && can(v, 'catalog.manage') ? sb.from('fabrics').select('id,sku,name').or(`sku.ilike.%${safe}%,name->>fr.ilike.%${safe}%`).limit(10) : Promise.resolve({ data: [] }),
  ]);
  const ids = (people ?? []).map((p) => p.id);
  const { data: orders } = go && can(v, 'orders.view_all')
    ? await sb.from('orders').select('id,order_number,status,total,created_at,customer:profiles!orders_customer_id_fkey(full_name)').or(ids.length ? `order_number.ilike.%${safe}%,customer_id.in.(${ids.join(',')})` : `order_number.ilike.%${safe}%`).order('created_at', { ascending: false }).limit(20)
    : { data: [] };
  type O = { id: string; order_number: string; status: string; total: number; created_at: string; customer: { full_name: string | null } | null };
  const total = (people?.length ?? 0) + (orders?.length ?? 0) + (fabrics?.length ?? 0);
  const box = 'card !p-0 overflow-hidden';
  const head = 'flex items-center gap-2 px-5 py-3.5 border-b border-line eyebrow';
  return (
    <div>
      <AdminHeader eyebrow={t('common.search')} title={q ? `« ${q} »` : t('common.search')} lead={go ? t('search.results', { n: total }) : t('search.hint')} />
      <NavForm className="search-pill !bg-white !border-line max-w-xl mb-8"><Icon name="search" size={17} className="text-stone" /><input name="q" defaultValue={q} autoFocus className="bg-transparent outline-none flex-1 text-sm" placeholder={t('shell.searchPh')} aria-label={t('common.search')} /></NavForm>
      {go && total === 0 && <div className="empty-state"><Icon name="search" size={26} className="text-gold" /><p className="font-serif text-2xl">{t('search.none')}</p></div>}
      <div className="grid xl:grid-cols-2 gap-5">
        {(people?.length ?? 0) > 0 && <section className={box}><p className={head}><Icon name="customers" size={16} />{t('admin.customers')}</p>
          <ul>{people!.map((p) => <li key={p.id}><Link href={`/${locale}/admin/customers/${p.id}`} className="flex items-center gap-3 px-5 py-3 border-b border-line/60 hover:bg-[#FBF7F0]">
            <span className="inline-flex w-9 h-9 rounded-full bg-ink text-gold-soft items-center justify-center font-serif shrink-0">{(p.full_name ?? '?')[0]?.toUpperCase()}</span>
            <span className="min-w-0"><span className="block font-medium truncate">{p.full_name ?? '—'}</span><span className="block text-xs text-stone truncate" dir="ltr">{[p.phone, p.email].filter(Boolean).join(' · ')}</span></span>
            {p.is_walk_in && <span className="badge ms-auto">{t('shop.walkIn')}</span>}</Link></li>)}</ul></section>}
        {(orders?.length ?? 0) > 0 && <section className={box}><p className={head}><Icon name="orders" size={16} />{t('admin.orders')}</p>
          <ul>{(orders as unknown as O[]).map((o) => <li key={o.id}><Link href={`/${locale}/admin/orders/${o.id}`} className="flex items-center gap-3 px-5 py-3 border-b border-line/60 hover:bg-[#FBF7F0]">
            <span className="min-w-0 flex-1"><span className="block font-medium" dir="ltr">{o.order_number}</span><span className="block text-xs text-stone truncate">{o.customer?.full_name ?? '—'} · {formatDate(o.created_at, locale)}</span></span>
            <StatusBadge code={o.status} statuses={(statuses ?? []) as { code: string; name: LText }[]} locale={locale} /><span className="num text-sm">{formatMoney(o.total, locale)}</span></Link></li>)}</ul></section>}
        {(fabrics?.length ?? 0) > 0 && <section className={box}><p className={head}><Icon name="fabrics" size={16} />{t('admin.fabrics')}</p>
          <ul>{fabrics!.map((f) => <li key={f.id}><Link href={`/${locale}/admin/fabrics/${f.id}`} className="flex justify-between gap-3 px-5 py-3 border-b border-line/60 hover:bg-[#FBF7F0]"><span>{lt(f.name as LText, locale)}</span><span className="text-xs text-stone" dir="ltr">{f.sku}</span></Link></li>)}</ul></section>}
      </div>
    </div>
  );
}
