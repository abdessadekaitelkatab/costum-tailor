import Link from 'next/link';
import { dictionaries } from '@ct/shared';
import { i18n } from '@/lib/i18n';
export default async function Confirmation({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ n?: string }> }) {
  const { locale, t } = await i18n(params);
  const { n = '' } = await searchParams;
  const safe = /^CT\d{2}-\d{6}$/.test(n) ? n : '';
  return (
    <div className="container-x max-w-2xl py-20 text-center">
      <p className="eyebrow">{t('brand.name')}</p>
      <h1 className="h-display text-6xl mt-3">{t('checkout.confirmed')}</h1>
      <p className="mt-5 text-lg">{t('checkout.confirmedLead', { number: safe })}</p>
      <h2 className="label mt-12">{t('checkout.nextSteps')}</h2>
      <ol className="mt-3 space-y-2">{dictionaries[locale].checkout.nextStepsList.map((s, i) => <li key={i}><span className="text-gold me-2">{i + 1}.</span>{s}</li>)}</ol>
      <div className="mt-10 flex flex-wrap gap-3 justify-center">
        {safe && <Link href={`/${locale}/account/orders/${safe}`} className="btn btn-primary">{t('checkout.viewOrder')}</Link>}
        <Link href={`/${locale}/appointments`} className="btn btn-ghost">{t('checkout.bookFitting')}</Link>
      </div>
    </div>
  );
}
