import { i18n } from '@/lib/i18n';
import { TableLabels } from '@/components/table-labels';
import { SideNav } from '@/components/side-nav';
import { can, requirePermission } from '@/lib/auth';
import { isConfigured } from '@/lib/supabase/env';
import { NotConfigured } from '@/components/ui';

export default async function WorkshopLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  if (!isConfigured) return <div className="container-x py-20"><NotConfigured locale={locale} /></div>;
  const v = await requirePermission(locale, 'workshop.access', `/${locale}/workshop`);
  const items = [
    { href: `/${locale}/workshop`, label: t('workshop.allOrders') },
    ...(can(v, 'orders.manage') || can(v, 'analytics.view') ? [{ href: `/${locale}/admin`, label: `${t('nav.admin')} →`, accent: true }] : []),
  ];
  return (
    <div className="container-x pt-5 lg:pt-10 pb-20 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[230px_minmax(0,1fr)] gap-5 lg:gap-10">
      <TableLabels />
      <SideNav eyebrow={t('workshop.title')} title={v.full_name ?? 'COSTUM TAILOR'} items={items} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
