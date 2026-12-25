import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { isConfigured } from '@/lib/supabase/env';
import { NotConfigured } from '@/components/ui';
import { StaffFrame } from '@/lib/staff-shell';

export default async function WorkshopLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  if (!isConfigured) return <div className="container-x py-20"><NotConfigured locale={locale} /></div>;
  const v = await requirePermission(locale, 'workshop.access', `/${locale}/workshop`);
  const items = [
    { href: `/${locale}/workshop`, label: t('workshop.allOrders'), icon: 'workshop', exact: true },
    { href: `/${locale}/workshop/drafts`, label: t('draft.page'), icon: 'edit' },
    ...(can(v, 'orders.view_all') ? [{ href: `/${locale}/admin/agenda`, label: t('rappel.page'), icon: 'clock' }] : []),
    ...(can(v, 'orders.view_all') ? [{ href: `/${locale}/admin/planning`, label: t('due.planning'), icon: 'calendar' }] : []),
    ...(can(v, 'orders.manage') || can(v, 'analytics.view') ? [{ href: `/${locale}/admin`, label: t('nav.admin'), icon: 'dashboard', accent: true }] : []),
  ];
  return <StaffFrame locale={locale} v={v} nav={items} section={t('workshop.title')} area="workshop">{children}</StaffFrame>;
}
