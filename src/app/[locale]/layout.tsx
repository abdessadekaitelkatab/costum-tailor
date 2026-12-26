import type { Metadata, Viewport } from 'next';
import { Cormorant_Garamond, Inter, IBM_Plex_Sans_Arabic, Noto_Naskh_Arabic } from 'next/font/google';
import { dir, LOCALES } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import { SiteChrome } from '@/components/site-chrome';
import { AuthLinkCatcher } from '@/components/auth-link-catcher';
import { NavProgress } from '@/components/nav-progress';
import { ExternalFiles } from '@/components/external-files';
import { Suspense } from 'react';
import '../globals.css';

// Luxury redesign (person's brief 2026-12-11): Cormorant Garamond for headings, Inter for the interface and figures.
const cormorant = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-cormorant', display: 'swap' });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const plexAr = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['300', '400', '500', '600'], variable: '--font-plex-ar', display: 'swap' });
const naskh = Noto_Naskh_Arabic({ subsets: ['arabic'], weight: ['400', '500', '600'], variable: '--font-naskh', display: 'swap' });

export function generateStaticParams() { return LOCALES.map((locale) => ({ locale })); }
export const viewport: Viewport = { themeColor: '#111111', width: 'device-width', initialScale: 1 };
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { t } = await i18n(params);
  return { title: { default: 'COSTUM TAILOR', template: '%s · COSTUM TAILOR' }, description: t('home.heroLead'), icons: { icon: [{ url: '/brand/icon-64.png?v=2', sizes: '64x64', type: 'image/png' }, { url: '/brand/app-192.png?v=2', sizes: '192x192', type: 'image/png' }], shortcut: '/favicon.ico', apple: { url: '/brand/apple-icon.png?v=2', sizes: '180x180' } },
    // opens full screen, like an app, once added to the iPad / iPhone home screen
    appleWebApp: { capable: true, title: 'Costum Tailor', statusBarStyle: 'black' } };
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await i18n(params);
  return (
    <html lang={locale} dir={dir(locale)} className={`${cormorant.variable} ${inter.variable} ${plexAr.variable} ${naskh.variable}`}>
      <body className="min-h-dvh flex flex-col overflow-x-clip">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-ink focus:text-ivory focus:p-3">Skip</a>
        <SiteChrome><Header locale={locale} /></SiteChrome>
        <AuthLinkCatcher locale={locale} />
        <ExternalFiles locale={locale} />
        <Suspense fallback={null}><NavProgress /></Suspense>
        <main id="main" className="flex-1">{children}</main>
        <SiteChrome><Footer locale={locale} /></SiteChrome>
      </body>
    </html>
  );
}
