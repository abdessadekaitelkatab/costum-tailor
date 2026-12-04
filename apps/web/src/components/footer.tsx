import Link from 'next/link';
import { makeT, type Locale } from '@ct/shared';
export function Footer({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  return (
    <footer className="bg-ink text-ivory/80 mt-24">
      <div className="container-x py-16 grid gap-10 md:grid-cols-4">
        <div className="md:col-span-2">
          <p className="font-serif text-2xl tracking-[0.22em] text-ivory" dir="ltr">COSTUM <span className="text-gold">TAILOR</span></p>
          <p className="mt-4 max-w-sm text-sm">{t('footer.about')}</p>
        </div>
        <nav className="flex flex-col gap-2 text-sm">
          <Link className="link-u w-fit" href={`/${locale}/collections/men`}>{t('nav.men')}</Link>
          <Link className="link-u w-fit" href={`/${locale}/collections/women`}>{t('nav.women')}</Link>
          <Link className="link-u w-fit" href={`/${locale}/fabrics`}>{t('nav.fabrics')}</Link>
          <Link className="link-u w-fit" href={`/${locale}/appointments`}>{t('nav.appointment')}</Link>
        </nav>
        <nav className="flex flex-col gap-2 text-sm">
          <Link className="link-u w-fit" href={`/${locale}/privacy`}>{t('footer.privacy')}</Link>
          <Link className="link-u w-fit" href={`/${locale}/terms`}>{t('footer.terms')}</Link>
          <Link className="link-u w-fit" href={`/${locale}/account`}>{t('nav.account')}</Link>
        </nav>
      </div>
      <div className="border-t border-white/10"><div className="container-x py-5 text-xs flex flex-wrap gap-x-6 gap-y-2 justify-between"><span>© {new Date().getFullYear()} COSTUM TAILOR. {t('footer.rights')}</span><span>{t('footer.dataNotice')}</span></div></div>
    </footer>
  );
}
