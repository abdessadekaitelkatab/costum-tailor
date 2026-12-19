import Link from 'next/link';
import { redirect } from 'next/navigation';
import { i18n } from '@/lib/i18n';
import { can, getViewer } from '@/lib/auth';
import { OfflineWipe } from '@/components/offline-wipe';

/** Platform entry: signed-in people go straight to their space; everyone else sees the sign-in landing. */
export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await getViewer();
  if (v) {
    // Workshop staff (chef d'atelier, tailleurs) land on the workshop; shop/admin staff on the administration.
    if (can(v, 'workshop.access') && !can(v, 'orders.manage')) redirect(`/${locale}/workshop`);
    if (can(v, 'orders.view_all') || can(v, 'analytics.view') || can(v, 'customers.view')) redirect(`/${locale}/admin`);
    if (can(v, 'workshop.access')) redirect(`/${locale}/workshop`);
    redirect(`/${locale}/account`);
  }
  return (
    <section className="bg-ink text-ivory min-h-[calc(100svh-4rem)] flex items-center -mb-24">
      <OfflineWipe />
      <div className="container-x grid lg:grid-cols-[1.2fr_1fr] gap-10 lg:gap-14 py-12 lg:py-20 items-center">
        <div className="fade-in">
          <p className="eyebrow text-gold">{t('platform.eyebrow')}</p>
          <h1 className="h-display hero text-[clamp(2rem,5vw,4rem)] mt-5 max-w-3xl">{t('platform.title')}</h1>
          <p className="mt-5 max-w-xl text-ivory/75 text-base lg:text-lg">{t('platform.lead')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={`/${locale}/login`} className="btn btn-gold">{t('platform.signIn')}</Link>
            <Link href={`/${locale}/signup`} className="btn btn-ghost !text-ivory !border-ivory/40">{t('platform.signUp')}</Link>
          </div>
          <p className="mt-6 text-sm text-ivory/60 max-w-md">{t('platform.receiptHint')}</p>
        </div>
        <div>
        <img src="/models/atelier-tailor.webp" alt="" className="w-full aspect-[4/5] object-cover mb-8 hidden lg:block" />
        <ul className="border-t border-ivory/15">
          {(['p1', 'p2', 'p3'] as const).map((k, i) => (
            <li key={k} className="flex gap-4 items-baseline py-4 lg:py-5 border-b border-ivory/15">
              <span className="font-serif text-gold text-2xl w-6">{i + 1}</span>
              <span className="text-base lg:text-lg">{t(`platform.${k}`)}</span>
            </li>
          ))}
        </ul>
        </div>
      </div>
    </section>
  );
}
