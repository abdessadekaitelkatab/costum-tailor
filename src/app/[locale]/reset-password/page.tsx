import { i18n } from '@/lib/i18n';
import { ResetPassword } from '@/components/reset-password';
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await i18n(params);
  return <ResetPassword locale={locale} />;
}
