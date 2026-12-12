import Link from 'next/link';
import { notFound } from 'next/navigation';
import { lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { getCategories, getFabrics, getProducts } from '@/lib/catalog';
import { Empty, NotConfigured, PageTitle, ProductCard } from '@/components/ui';

export default async function Collection({ params, searchParams }: { params: Promise<{ locale: string; gender: string }>; searchParams: Promise<{ category?: string }> }) {
  const { locale, t } = await i18n(params);
  const { gender } = await params;
  if (gender !== 'men' && gender !== 'women') notFound();
  const { category } = await searchParams;
  const [cats, products, fabrics] = await Promise.all([getCategories(gender), getProducts({ gender, category }), getFabrics()]);
  return (
    <div className="container-x">
      <PageTitle eyebrow={t('brand.name')} title={gender === 'men' ? t('home.menTitle') : t('home.womenTitle')} lead={gender === 'men' ? t('home.menLead') : t('home.womenLead')} />
      <NotConfigured locale={locale} />
      <nav className="flex gap-2 overflow-x-auto pb-2 border-b hairline mb-10" aria-label={t('common.filter')}>
        <Link href={`/${locale}/collections/${gender}`} className={`btn btn-sm ${!category ? 'btn-primary' : 'btn-ghost border-line'}`}>{t('catalog.allCategories')}</Link>
        {cats.map((c) => <Link key={c.id} href={`/${locale}/collections/${gender}?category=${c.slug}`} className={`btn btn-sm ${category === c.slug ? 'btn-primary' : 'btn-ghost border-line'}`}>{lt(c.name, locale)}</Link>)}
      </nav>
      {products.length
        ? <div className="grid gap-x-6 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">{products.map((p, i) => <ProductCard key={p.id} p={p} locale={locale} color={fabrics[i % Math.max(1, fabrics.length)]?.color_hex} />)}</div>
        : <Empty>{t('catalog.noProducts')}</Empty>}
    </div>
  );
}
