import { i18n } from '@/lib/i18n';
import { AuthForm } from '@/components/auth-form';
import { OfflineWipe } from '@/components/offline-wipe';
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> }) {
  const { locale } = await i18n(params);
  const { next } = await searchParams;
  return <><OfflineWipe /><AuthForm kind="signin" locale={locale} next={next} /></>;
}
