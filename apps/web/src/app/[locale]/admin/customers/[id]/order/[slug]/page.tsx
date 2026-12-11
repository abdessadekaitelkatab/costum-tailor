import Link from 'next/link';
import { notFound } from 'next/navigation';
import { lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getPaymentMethods, getProduct } from '@/lib/catalog';
import { Configurator } from '@/components/configurator';

export default async function ShopOrderConfigure({ params, searchParams }: { params: Promise<{ locale: string; id: string; slug: string }>; searchParams: Promise<{ profile?: string }> }) {
  const { profile: wanted } = await searchParams;
  const { locale, t } = await i18n(params);
  const { id, slug } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requirePermission(locale, 'orders.manage');
  const sb = (await supabaseServer())!;
  const [d, { data: c }, pms] = await Promise.all([getProduct(slug), sb.from('profiles').select('id,full_name,email').eq('id', id).eq('role', 'customer').maybeSingle(), getPaymentMethods()]);
  if (!d || !c) notFound();
  const [{ data: profiles }, { data: intake }] = await Promise.all([
    sb.from('measurement_profiles').select('id,name').eq('user_id', id).eq('gender', d.product.gender).order('created_at'),
    sb.from('profiles').select('atelier,make_request').eq('id', id).maybeSingle(),
  ]);
  const ik = intake as { atelier: string | null; make_request: string | null } | null;
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers/${id}`}>{c.full_name ?? c.email}</Link> · <Link className="link-u" href={`/${locale}/admin/customers/${id}/order`}>{t('shop.newOrder')}</Link></p>
      <h1 className="h-display text-4xl mt-1 mb-8">{lt(d.product.name, locale)}</h1>
      <Configurator locale={locale} product={d.product} fabrics={d.fabrics} options={d.options} signedIn
        shop={{ customerId: id, profiles: profiles ?? [], profileId: (profiles ?? []).some((x) => x.id === wanted) ? wanted : undefined, payments: pms.filter((p) => p.enabled).map((p) => p.code), newProfileHref: `/${locale}/admin/customers/${id}/measurements/new`, atelier: ik?.atelier, make: ik?.make_request }} />
    </div>
  );
}
