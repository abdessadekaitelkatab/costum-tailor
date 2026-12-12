import Link from 'next/link';
import { notFound } from 'next/navigation';
import { lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getPaymentMethods, getProduct } from '@/lib/catalog';
import { Configurator } from '@/components/configurator';
import { agreedPriceReady } from '@/lib/price-ready';

export default async function ShopOrderConfigure({ params, searchParams }: { params: Promise<{ locale: string; id: string; slug: string }>; searchParams: Promise<{ profile?: string; add?: string }> }) {
  const { profile: wanted, add } = await searchParams;
  const addId = add && /^[0-9a-f-]{36}$/i.test(add) ? add : '';
  const { locale, t } = await i18n(params);
  const { id, slug } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requirePermission(locale, 'orders.manage');
  const sb = (await supabaseServer())!;
  const [d, { data: c }, pms] = await Promise.all([getProduct(slug), sb.from('profiles').select('id,full_name,email').eq('id', id).eq('role', 'customer').maybeSingle(), getPaymentMethods()]);
  if (!d || !c) notFound();
  const [{ data: profiles }, { data: intake }, { data: target }, { data: recent }] = await Promise.all([
    sb.from('measurement_profiles').select('id,name').eq('user_id', id).eq('gender', d.product.gender).order('created_at'),
    sb.from('profiles').select('atelier,make_request').eq('id', id).maybeSingle(),
    addId ? sb.from('orders').select('id,order_number,status,service').eq('id', addId).eq('customer_id', id).maybeSingle() : Promise.resolve({ data: null }),
    // groups already in use (wedding parties...), suggested when a new order is opened
    addId ? Promise.resolve({ data: [] }) : sb.from('orders').select('group_label').not('group_label', 'is', null).order('created_at', { ascending: false }).limit(300),
  ]);
  if (addId && !target) notFound();
  const ik = intake as { atelier: string | null; make_request: string | null } | null;
  const groups = [...new Set(((recent ?? []) as { group_label: string | null }[]).map((r) => r.group_label).filter((g): g is string => !!g))].slice(0, 60);
  const addTo = target ? { orderId: target.id as string, orderNumber: target.order_number as string } : undefined;
  const sub = addTo ? `?add=${addTo.orderId}` : '';
  const locked = !!target && (target.service === 'retouche' || ['ready', 'shipped', 'delivered', 'cancelled'].includes(target.status as string));
  if (locked) return (
    <div className="empty-state"><p className="font-serif text-2xl">{t('piece.locked')}</p>
      <Link className="btn btn-primary btn-sm" href={`/${locale}/admin/orders/${target!.id}`}>{t('piece.back')}</Link></div>
  );
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers/${id}`}>{c.full_name ?? c.email}</Link> · {addTo ? <Link className="link-u" dir="ltr" href={`/${locale}/admin/orders/${addTo.orderId}`}>{addTo.orderNumber}</Link> : null}{addTo && ' · '}<Link className="link-u" href={`/${locale}/admin/customers/${id}/order${sub}`}>{addTo ? t('piece.add') : t('shop.newOrder')}</Link></p>
      <h1 className="h-display text-4xl mt-1 mb-8">{lt(d.product.name, locale)}</h1>
      <Configurator locale={locale} product={d.product} fabrics={d.fabrics} options={d.options} signedIn
        shop={{ priceReady: await agreedPriceReady(sb), customerId: id, profiles: profiles ?? [], profileId: (profiles ?? []).some((x) => x.id === wanted) ? wanted : undefined, payments: pms.filter((p) => p.enabled).map((p) => p.code), newProfileHref: `/${locale}/admin/customers/${id}/measurements/new`, atelier: ik?.atelier, make: ik?.make_request, addTo, groups }} />
    </div>
  );
}
