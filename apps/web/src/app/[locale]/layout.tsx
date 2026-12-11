import type { Metadata, Viewport } from 'next';
import { Montserrat, IBM_Plex_Sans_Arabic, Noto_Naskh_Arabic } from 'next/font/google';
import { dir, LOCALES } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import '../globals.css';

// Official platform font (person's choice 2026-12-11): Montserrat for titles and text.
const montserrat = Montserrat({ subsets: ['latin'], weight: ['300', '400', '500', '600'], variable: '--font-montserrat', display: 'swap' });
const plexAr = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['300', '400', '500', '600'], variable: '--font-plex-ar', display: 'swap' });
const naskh = Noto_Naskh_Arabic({ subsets: ['arabic'], weight: ['400', '500', '600'], variable: '--font-naskh', display: 'swap' });

export function generateStaticParams() { return LOCALES.map((locale) => ({ locale })); }
export const viewport: Viewport = { themeColor: '#111111', width: 'device-width', initialScale: 1 };
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { t } = await i18n(params);
  return { title: { default: 'COSTUM TAILOR', template: '%s · COSTUM TAILOR' }, description: t('home.heroLead'), icons: { icon: '/icon.svg' } };
}

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await i18n(params);
  return (
    <html lang={locale} dir={dir(locale)} className={`${montserrat.variable} ${plexAr.variable} ${naskh.variable}`}>
      <body className="min-h-dvh flex flex-col overflow-x-clip">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-ink focus:text-ivory focus:p-3">Skip</a>
        <Header locale={locale} />
        <main id="main" className="flex-1">{children}</main>
        <Footer locale={locale} />
      </body>
    </html>
  );
}
