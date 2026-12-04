import { formatMoney, lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { getFabrics } from '@/lib/catalog';
import { DemoBadge, Empty, NotConfigured, PageTitle, Swatch } from '@/components/ui';

export default async function Fabrics({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const fabrics = await getFabrics();
  return (
    <div className="container-x">
      <PageTitle eyebrow={t('nav.fabrics')} title={t('home.fabricsTitle')} lead={t('home.fabricsLead')} />
      <NotConfigured locale={locale} />
      {fabrics.length ? (
        <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {fabrics.map((f) => (
            <li key={f.id} className="card">
              <div className="aspect-[3/2] overflow-hidden"><Swatch f={f} size={1000} /></div>
              <div className="p-5">
                <div className="flex items-start justify-between gap-3"><h2 className="font-serif text-2xl">{lt(f.name, locale)}</h2><DemoBadge show={f.is_demo} locale={locale} /></div>
                <dl className="mt-4 grid grid-cols-2 gap-y-2 text-sm">
                  <dt className="text-stone">{t('catalog.sku')}</dt><dd dir="ltr" className="text-end">{f.sku}</dd>
                  <dt className="text-stone">{t('catalog.composition')}</dt><dd className="text-end">{f.composition}</dd>
                  {f.weight_gsm && <><dt className="text-stone">{t('catalog.weight')}</dt><dd className="text-end">{f.weight_gsm} g/m²</dd></>}
                  {f.texture && <><dt className="text-stone">{t('catalog.texture')}</dt><dd className="text-end">{f.texture}</dd></>}
                  {f.season && <><dt className="text-stone">{t('catalog.season')}</dt><dd className="text-end">{f.season}</dd></>}
                  <dt className="text-stone">{t('catalog.supplement')}</dt><dd className="text-end">{Number(f.price_supplement) > 0 ? formatMoney(f.price_supplement, locale) : t('config.included')}</dd>
                </dl>
                {!f.available && <p className="badge mt-4">{t('catalog.unavailable')}</p>}
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty>{t('common.empty')}</Empty>}
    </div>
  );
}
