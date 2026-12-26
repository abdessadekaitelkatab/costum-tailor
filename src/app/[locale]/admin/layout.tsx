import { redirect } from 'next/navigation';
import type { Permission } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requireViewer } from '@/lib/auth';
import { isConfigured } from '@/lib/supabase/env';
import { NotConfigured } from '@/components/ui';
import { StaffFrame } from '@/lib/staff-shell';

const ADMIN_PERMS: Permission[] = ['orders.view_all', 'payments.view', 'catalog.manage', 'customers.view', 'appointments.manage', 'employees.manage', 'settings.manage', 'analytics.view'];

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  if (!isConfigured) return <div className="container-x py-20"><NotConfigured locale={locale} /></div>;
  const v = await requireViewer(locale, `/${locale}/admin`);
  if (!ADMIN_PERMS.some((p) => can(v, p))) redirect(can(v, 'workshop.access') ? `/${locale}/workshop` : `/${locale}/account?denied=1`);
  const nav: [string, string, string, boolean][] = [
    ['', t('admin.dashboard'), 'dashboard', true],
    ['/orders', t('admin.orders'), 'orders', can(v, 'orders.view_all')],
    ['/drafts', t('draft.page'), 'edit', can(v, 'orders.manage') || can(v, 'measurements.manage')],
    ['/agenda', t('rappel.page'), 'clock', can(v, 'orders.view_all')],
    ['/planning', t('due.planning'), 'calendar', can(v, 'orders.view_all')],
    ['/cash', t('caisse.title'), 'wallet', can(v, 'payments.view')],
    ['/tailors', t('paie.title'), 'needle', can(v, 'payments.manage')],
    ['/products', t('admin.products'), 'products', can(v, 'catalog.manage')],
    ['/fabrics', t('admin.fabrics'), 'fabrics', can(v, 'catalog.manage')],
    ['/stock', t('stock.title'), 'box', can(v, 'catalog.manage')],
    ['/options', t('admin.options'), 'options', can(v, 'catalog.manage')],
    ['/customers', t('admin.customers'), 'customers', can(v, 'customers.view')],
    ['/reminders', t('remind.title'), 'bell', can(v, 'customers.view')],
    ['/appointments', t('admin.appointments'), 'appointments', can(v, 'appointments.manage')],
    ['/employees', t('admin.employees'), 'team', can(v, 'employees.manage')],
    ['/journal', t('journal.title'), 'clock', can(v, 'employees.manage')],
    ['/settings', t('admin.settings'), 'settings', can(v, 'settings.manage')],
  ];
  const items = [
    ...nav.filter(([, , , ok]) => ok).map(([href, label, icon]) => ({ href: `/${locale}/admin${href}`, label, icon, exact: href === '' })),
    ...(can(v, 'workshop.access') ? [{ href: `/${locale}/workshop`, label: t('nav.workshop'), icon: 'workshop', accent: true }] : []),
  ];
  return <StaffFrame locale={locale} v={v} nav={items} section={t('admin.title')} area="admin">{children}</StaffFrame>;
}
