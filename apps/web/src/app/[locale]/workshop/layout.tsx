import { i18n } from '@/lib/i18n';
import { TableLabels } from '@/components/table-labels';
import { requirePermission } from '@/lib/auth';
import { isConfigured } from '@/lib/supabase/env';
import { NotConfigured } from '@/components/ui';

export default async function WorkshopLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await i18n(params);
  if (!isConfigured) return <div className="container-x py-20"><NotConfigured locale={locale} /></div>;
  await requirePermission(locale, 'workshop.access', `/${locale}/workshop`);
  return <div className="container-x pt-5 lg:pt-10 pb-20"><TableLabels />{children}</div>;
}
