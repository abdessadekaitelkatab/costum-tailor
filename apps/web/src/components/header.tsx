import Link from 'next/link';
import { makeT, type Locale } from '@ct/shared';
import { getViewer, can } from '@/lib/auth';
import { BagLink, LocaleSwitcher, MobileMenu } from './client-bits';

export async function Header({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const v = await getViewer();
  const links = [
    { href: `/${locale}/collections/men`, label: t('nav.men') },
    { href: `/${locale}/collections/women`, label: t('nav.women') },
    { href: `/${locale}/fabrics`, label: t('nav.fabrics') },
    { href: `/${locale}#how`, label: t('nav.howItWorks') },
    { href: `/${locale}/appointments`, label: t('nav.appointment') },
  ];
  const staff = [
    ...(can(v, 'analytics.view') || can(v, 'orders.view_all') ? [{ href: `/${locale}/admin`, label: t('nav.admin') }] : []),
    ...(can(v, 'workshop.access') ? [{ href: `/${locale}/workshop`, label: t('nav.workshop') }] : []),
  ];
  return (
    <header className="sticky top-0 z-40 bg-ink text-ivory">
      {staff.length > 0 && (
        <div className="bg-gold/15 border-b border-white/10 text-[11px]"><div className="container-x flex gap-5 justify-end py-1.5">{staff.map((s) => <Link key={s.href} href={s.href} className="link-u uppercase tracking-widest">{s.label}</Link>)}</div></div>
      )}
      <div className="container-x flex items-center gap-6 h-16">
        <MobileMenu links={[...links, ...staff]} label={t('nav.menu')} closeLabel={t('nav.close')} />
        <Link href={`/${locale}`} className="font-serif text-xl tracking-[0.22em] whitespace-nowrap" dir="ltr">COSTUM <span className="text-gold">TAILOR</span></Link>
        <nav className="hidden lg:flex items-center gap-7 text-[13px] uppercase tracking-[0.14em] ms-6 rtl:tracking-normal rtl:text-sm">
          {links.map((l) => <Link key={l.href} href={l.href} className="link-u opacity-90 hover:opacity-100">{l.label}</Link>)}
        </nav>
        <div className="ms-auto flex items-center gap-5 text-sm">
          <LocaleSwitcher locale={locale} />
          <Link href={v ? `/${locale}/account` : `/${locale}/login`} className="link-u hidden sm:inline">{v ? t('nav.account') : t('nav.signIn')}</Link>
          <BagLink locale={locale} label={t('nav.bag')} />
        </div>
      </div>
    </header>
  );
}
