import type { Metadata } from 'next';
import { i18n } from '@/lib/i18n';
import { OfflineApp } from '@/components/offline-app';

// Offline mode screen. Kept by the service worker (public/sw.js) and shown for any page opened without internet.
// It reads nothing from the server: the data comes from the copy kept on the device (IndexedDB).
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { t } = await i18n(params);
  return { title: t('offline.title'), robots: { index: false, follow: false } };
}

export default async function OfflinePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await i18n(params);
  return <OfflineApp locale={locale} />;
}
