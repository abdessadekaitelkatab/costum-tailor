import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatMoney, lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getProducts } from '@/lib/catalog';
import { DemoBadge } from '@/components/ui';

export default async function ShopOrderPick({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requirePermission(locale, 'orders.manage');
  const sb = (await supabaseServer())!;
  const [{ data: c }, products] = await Promise.all([sb.from('profiles').select('id,full_name,email').eq('id', id).eq('role', 'customer').maybeSingle(), getProducts()]);
  if (!c) notFound();
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers/${id}`}>{c.full_name ?? c.email}</Link></p>
      <h1 className="h-display text-4xl mt-1">{t('shop.newOrder')}</h1>
      <p className="text-stone mt-2 text-sm">{t('shop.newOrderLead')}</p>
      {(['men', 'women'] as const).map((g) => {
        const list = products.filter((p) => p.gender === g);
        if (!list.length) return null;
        return (
          <section key={g} className="mt-8">
            <h2 className="label">{t(`common.${g}`)}</h2>
            <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {list.map((p) => (
                <li key={p.id}><Link href={`/${locale}/admin/customers/${id}/order/${p.slug}`} className="card p-4 flex justify-between gap-3 items-center hover:border-ink">
                  <span><span className="font-medium">{lt(p.name, locale)}</span> <DemoBadge show={p.is_demo} locale={locale} /></span>
                  <span className="num text-sm text-stone whitespace-nowrap">{formatMoney(p.base_price, locale)}</span>
                </Link></li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
