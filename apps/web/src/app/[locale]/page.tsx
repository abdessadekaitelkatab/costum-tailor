import Link from 'next/link';
import { lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { getFabrics, getProducts } from '@/lib/catalog';
import { GarmentArt } from '@/components/garment-art';
import { DemoBadge, NotConfigured, ProductCard, Swatch } from '@/components/ui';
import { Newsletter } from '@/components/newsletter';

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const [men, women, fabrics] = await Promise.all([getProducts({ gender: 'men' }), getProducts({ gender: 'women' }), getFabrics()]);
  const how = (await import('@ct/shared')).dictionaries[locale].home.how;
  const craft = (await import('@ct/shared')).dictionaries[locale].home.craftPoints;
  return (
    <>
      <section className="bg-ink text-ivory overflow-hidden">
        <div className="container-x grid lg:grid-cols-[1.1fr_1fr] gap-10 items-end pt-14 lg:pt-24">
          <div className="pb-14 lg:pb-28 fade-in">
            <p className="eyebrow text-gold">{t('brand.tagline')}</p>
            <h1 className="h-display text-[clamp(2.75rem,7vw,6.5rem)] mt-5" dir="ltr">{t('home.heroTitle').split('. ').map((s, i, a) => <span key={i} className="block">{s}{i < a.length - 1 ? '.' : ''}</span>)}</h1>
            {locale === 'ar' && <p className="mt-6 text-2xl font-serif text-gold">{t('home.heroTitle')}</p>}
            <p className="mt-7 max-w-lg text-ivory/75 text-lg">{t('home.heroLead')}</p>
            <div className="mt-10 flex flex-wrap gap-4">
              <Link href={`/${locale}/collections/men`} className="btn btn-gold">{t('home.heroCta')}</Link>
              <Link href={`/${locale}/appointments`} className="btn btn-ghost">{t('home.heroSecondary')}</Link>
            </div>
          </div>
          <div className="relative grid grid-cols-2 gap-4 self-end">
            <div className="translate-y-6"><GarmentArt parts={['jacket', 'trousers', 'waistcoat']} gender="men" color="#1C2A44" style={{ lapel: 'peak' }} background={false} className="w-full drop-shadow-2xl" title="Three-piece suit" /></div>
            <div className="-translate-y-2"><GarmentArt parts={['jacket', 'trousers']} gender="women" color="#C9B48F" style={{ lapel: 'shawl', buttons: 'one' }} background={false} className="w-full drop-shadow-2xl" title="Women's suit" /></div>
            <div aria-hidden className="absolute -z-0 inset-x-0 bottom-0 h-px bg-gold/40" />
          </div>
        </div>
      </section>

      <div className="container-x mt-6"><NotConfigured locale={locale} /></div>

      {[{ g: 'men' as const, title: t('home.menTitle'), lead: t('home.menLead'), items: men }, { g: 'women' as const, title: t('home.womenTitle'), lead: t('home.womenLead'), items: women }].map((c) => (
        <section key={c.g} className="container-x pt-24">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <div><h2 className="h-display text-4xl md:text-5xl">{c.title}</h2><p className="text-stone mt-2">{c.lead}</p></div>
            <Link href={`/${locale}/collections/${c.g}`} className="btn btn-ghost btn-sm">{t('home.discover')}</Link>
          </div>
          {c.items.length
            ? <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">{c.items.slice(0, 4).map((p, i) => <ProductCard key={p.id} p={p} locale={locale} color={fabrics[i % Math.max(1, fabrics.length)]?.color_hex} />)}</div>
            : <p className="text-stone border-t hairline pt-6">{t('catalog.noProducts')}</p>}
        </section>
      ))}

      <section id="how" className="mt-28 bg-ivory py-24 scroll-mt-20">
        <div className="container-x">
          <h2 className="h-display text-4xl md:text-5xl">{t('home.howTitle')}</h2>
          <ol className="mt-14 grid gap-10 md:grid-cols-4">
            {how.map((s, i) => (
              <li key={i} className="border-t border-ink pt-6">
                <span className="font-serif text-5xl text-gold">{String(i + 1).padStart(2, '0')}</span>
                <h3 className="font-serif text-2xl mt-4">{s.t}</h3><p className="text-stone mt-2">{s.d}</p>
              </li>
            ))}
          </ol>
          <Link href={`/${locale}/collections/men`} className="btn btn-primary mt-14">{t('home.heroCta')}</Link>
        </div>
      </section>

      <section className="container-x pt-24 grid lg:grid-cols-[1fr_1.4fr] gap-12 items-center">
        <div>
          <h2 className="h-display text-4xl md:text-5xl">{t('home.fabricsTitle')}</h2>
          <p className="text-stone mt-4 max-w-md">{t('home.fabricsLead')}</p>
          <Link href={`/${locale}/fabrics`} className="btn btn-ghost btn-sm mt-8">{t('home.fabricsCta')}</Link>
        </div>
        {fabrics.length
          ? <ul className="grid grid-cols-3 sm:grid-cols-4 gap-4">{fabrics.slice(0, 8).map((f) => (
              <li key={f.id}><Swatch f={f} size={160} /><p className="text-xs mt-2 truncate">{lt(f.name, locale)}</p><DemoBadge show={f.is_demo} locale={locale} /></li>
            ))}</ul>
          : <p className="text-stone">{t('common.empty')}</p>}
      </section>

      <section className="mt-28 bg-ink text-ivory">
        <div className="container-x py-24 grid lg:grid-cols-2 gap-12 items-center">
          <svg viewBox="0 0 400 260" className="w-full max-w-lg" aria-hidden>
            <rect width="400" height="260" fill="none" />
            <g stroke="#B69A70" fill="none" strokeWidth="1">
              <path d="M40 220 L120 40 L280 40 L360 220 Z" strokeDasharray="4 4" opacity=".6" />
              <path d="M90 200 L150 70 Q200 90 250 70 L310 200" />
              <path d="M150 70 L200 150 L250 70" />
              {Array.from({ length: 33 }, (_, i) => <line key={i} x1={40 + i * 10} y1="240" x2={40 + i * 10} y2={i % 5 === 0 ? 228 : 234} />)}
              <line x1="40" y1="240" x2="360" y2="240" />
            </g>
            <text x="200" y="30" textAnchor="middle" fill="#B69A70" fontSize="10" letterSpacing="3">PATRON · PATTERN</text>
          </svg>
          <div>
            <h2 className="h-display text-4xl md:text-5xl">{t('home.craftTitle')}</h2>
            <p className="mt-5 text-ivory/75 max-w-lg">{t('home.craftLead')}</p>
            <ul className="mt-8 space-y-3">{craft.map((c) => <li key={c} className="flex gap-3 items-center"><span className="w-6 h-px bg-gold" />{c}</li>)}</ul>
          </div>
        </div>
      </section>

      <section className="container-x pt-24">
        <h2 className="h-display text-4xl md:text-5xl">{t('home.testimonialsTitle')}</h2>
        <p className="mt-6 text-stone border-t hairline pt-6">{t('home.testimonialsEmpty')}</p>
      </section>

      <section className="container-x pt-24">
        <div className="bg-ivory p-10 md:p-16 grid md:grid-cols-[1.5fr_1fr] gap-8 items-center">
          <div><h2 className="h-display text-4xl">{t('home.appointmentTitle')}</h2><p className="text-stone mt-3 max-w-lg">{t('home.appointmentLead')}</p></div>
          <Link href={`/${locale}/appointments`} className="btn btn-primary justify-self-start md:justify-self-end">{t('home.appointmentCta')}</Link>
        </div>
      </section>

      <section className="container-x pt-24">
        <div className="bg-ink text-ivory p-10 md:p-16">
          <h2 className="h-display text-3xl md:text-4xl">{t('home.newsletterTitle')}</h2>
          <p className="text-ivory/70 mt-2 mb-8">{t('home.newsletterLead')}</p>
          <Newsletter locale={locale} />
        </div>
      </section>
    </>
  );
}
