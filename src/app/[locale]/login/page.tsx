import { i18n } from '@/lib/i18n';
import { AuthForm } from '@/components/auth-form';
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> }) {
  const { locale } = await i18n(params);
  const { next } = await searchParams;
  return <AuthForm kind="signin" locale={locale} next={next} />;
}
