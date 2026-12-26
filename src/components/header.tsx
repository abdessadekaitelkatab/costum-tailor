import Link from 'next/link';
import { makeT, type Locale } from '@ct/shared';
import { getViewer, can } from '@/lib/auth';
import { LocaleSwitcher, MobileMenu } from './client-bits';

export async function Header({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const v = await getViewer();
  // Management platform: no public shop. Customers get their own space, staff their dashboards.
  const links = v && v.role === 'customer' ? [
    { href: `/${locale}/account/orders`, label: t('platform.orders') },
    { href: `/${locale}/account/measurements`, label: t('platform.measures') },
    { href: `/${locale}/account/appointments`, label: t('platform.appointments') },
  ] : [];
  const staff = [
    ...(can(v, 'analytics.view') || can(v, 'orders.view_all') ? [{ href: `/${locale}/admin`, label: t('nav.admin') }] : []),
    ...(can(v, 'workshop.access') ? [{ href: `/${locale}/workshop`, label: t('nav.workshop') }] : []),
  ];
  return (
    <header className="sticky top-0 z-40 bg-ink text-ivory">
      {staff.length > 0 && (
        <div className="bg-gold/15 border-b border-white/10 text-[11px]"><div className="container-x flex gap-5 justify-end py-1.5">{staff.map((s) => <Link key={s.href} href={s.href} className="link-u uppercase tracking-widest">{s.label}</Link>)}</div></div>
      )}
      <div className="container-x flex items-center gap-3 sm:gap-6 h-14 sm:h-16">
        <MobileMenu links={[...links, ...staff, { href: v ? `/${locale}/account` : `/${locale}/login`, label: v ? t('nav.account') : t('nav.signIn') }]} label={t('nav.menu')} closeLabel={t('nav.close')} />
        <Link href={`/${locale}`} className="font-serif text-base sm:text-xl tracking-[0.16em] sm:tracking-[0.22em] whitespace-nowrap" dir="ltr">COSTUM <span className="text-gold">TAILOR</span></Link>
        <nav className="hidden lg:flex items-center gap-7 text-[13px] uppercase tracking-[0.14em] ms-6 rtl:tracking-normal rtl:text-sm">
          {links.map((l) => <Link key={l.href} href={l.href} className="link-u opacity-90 hover:opacity-100">{l.label}</Link>)}
        </nav>
        <div className="ms-auto flex items-center gap-3 sm:gap-5 text-sm">
          <LocaleSwitcher locale={locale} />
          <Link href={v ? `/${locale}/account` : `/${locale}/login`} className="link-u hidden sm:inline">{v ? t('nav.account') : t('nav.signIn')}</Link>
        </div>
      </div>
    </header>
  );
}
