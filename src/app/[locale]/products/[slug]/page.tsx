import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatMoney, lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { getProduct } from '@/lib/catalog';
import { GarmentArt } from '@/components/garment-art';
import { DemoBadge, imageSrc, NotConfigured, Swatch } from '@/components/ui';

export default async function ProductPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, t } = await i18n(params);
  const { slug } = await params;
  const d = await getProduct(slug);
  if (!d) return <div className="container-x py-24"><NotConfigured locale={locale} /><p className="mt-6 text-stone">{t('err.not_found')}</p></div>;
  const { product: p, fabrics, options } = d;
  const colors = [...new Map(fabrics.filter((f) => f.color_hex).map((f) => [f.color_hex, f])).values()];
  return (
    <div className="container-x pt-10">
      <nav className="text-xs text-stone mb-6 flex gap-2"><Link className="link-u" href={`/${locale}/collections/${p.gender}`}>{p.gender === 'men' ? t('nav.men') : t('nav.women')}</Link><span>/</span>{p.category && <Link className="link-u" href={`/${locale}/collections/${p.gender}?category=${p.category.slug}`}>{lt(p.category.name, locale)}</Link>}</nav>
      <div className="grid lg:grid-cols-[1.25fr_1fr] gap-12">
        <div className="grid gap-4 sm:grid-cols-2">
          {p.images.length
            // eslint-disable-next-line @next/next/no-img-element
            ? p.images.map((img, i) => <img key={img.id} src={imageSrc(img)} alt={lt(img.alt, locale) || lt(p.name, locale)} className={`w-full object-cover bg-[#EFEBE3] ${i === 0 ? 'sm:col-span-2 aspect-[4/3]' : 'aspect-[4/5]'}`} />)
            : <>
                <div className="sm:col-span-2 bg-[#EFEBE3]"><GarmentArt parts={p.parts} gender={p.gender} color={fabrics[0]?.color_hex} className="w-full max-h-[620px]" title={lt(p.name, locale)} /></div>
                {fabrics.slice(1, 3).map((f) => <div key={f.id} className="bg-[#EFEBE3]"><GarmentArt parts={p.parts} gender={p.gender} color={f.color_hex} style={{ lapel: 'peak' }} className="w-full" title={lt(f.name, locale)} /></div>)}
              </>}
        </div>
        <div className="lg:sticky lg:top-24 self-start">
          <DemoBadge show={p.is_demo} locale={locale} />
          <h1 className="h-display text-5xl mt-3">{lt(p.name, locale)}</h1>
          <p className="mt-3 text-lg">{t('common.from')} {formatMoney(p.base_price, locale, p.currency)}</p>
          <p className="mt-6 text-stone leading-relaxed">{lt(p.description, locale)}</p>
          <Link href={`/${locale}/customize/${p.slug}`} className="btn btn-primary w-full mt-8">{t('catalog.customize')}</Link>
          <dl className="mt-10 divide-y hairline border-y hairline text-sm">
            <div className="py-4 flex justify-between gap-6"><dt className="text-stone">{t('catalog.productionTime')}</dt><dd>{p.production_days} {t('common.days')}</dd></div>
            <div className="py-4 flex justify-between gap-6"><dt className="text-stone">{t('catalog.estimated')}</dt><dd className="text-end">{t('catalog.estimatedValue', { days: p.production_days })}</dd></div>
            <div className="py-4"><dt className="text-stone mb-3">{t('catalog.colors')}</dt><dd className="flex flex-wrap gap-2">{colors.map((f) => <span key={f.id} title={lt(f.color_name, locale)}><Swatch f={f} size={28} /></span>)}</dd></div>
            <div className="py-4"><dt className="text-stone mb-2">{t('catalog.options')}</dt><dd className="flex flex-wrap gap-x-4 gap-y-1">{options.map((o) => <span key={o.id}>{lt(o.name, locale)}</span>)}</dd></div>
          </dl>
          <h2 className="font-serif text-2xl mt-10">{t('catalog.fabricInfo')}</h2>
          <ul className="mt-4 space-y-3">
            {fabrics.map((f) => (
              <li key={f.id} className="flex gap-4 items-center">
                <Swatch f={f} size={48} />
                <div className="text-sm flex-1"><p>{lt(f.name, locale)}</p><p className="text-stone">{f.composition}{f.weight_gsm ? ` · ${f.weight_gsm} g/m²` : ''}</p></div>
                <span className="text-sm whitespace-nowrap">{Number(f.price_supplement) > 0 ? `+ ${formatMoney(f.price_supplement, locale)}` : t('config.included')}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
