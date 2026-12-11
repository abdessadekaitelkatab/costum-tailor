import { redirect } from 'next/navigation';
import type { Permission } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { TableLabels } from '@/components/table-labels';
import { SideNav } from '@/components/side-nav';
import { can, requireViewer } from '@/lib/auth';
import { isConfigured } from '@/lib/supabase/env';
import { NotConfigured } from '@/components/ui';

const ADMIN_PERMS: Permission[] = ['orders.view_all', 'catalog.manage', 'customers.view', 'appointments.manage', 'employees.manage', 'settings.manage', 'analytics.view'];

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  if (!isConfigured) return <div className="container-x py-20"><NotConfigured locale={locale} /></div>;
  const v = await requireViewer(locale, `/${locale}/admin`);
  if (!ADMIN_PERMS.some((p) => can(v, p))) redirect(can(v, 'workshop.access') ? `/${locale}/workshop` : `/${locale}/account?denied=1`);
  const nav: [string, string, boolean][] = [
    ['', t('admin.dashboard'), true],
    ['/orders', t('admin.orders'), can(v, 'orders.view_all')],
    ['/products', t('admin.products'), can(v, 'catalog.manage')],
    ['/fabrics', t('admin.fabrics'), can(v, 'catalog.manage')],
    ['/options', t('admin.options'), can(v, 'catalog.manage')],
    ['/customers', t('admin.customers'), can(v, 'customers.view')],
    ['/appointments', t('admin.appointments'), can(v, 'appointments.manage')],
    ['/employees', t('admin.employees'), can(v, 'employees.manage')],
    ['/settings', t('admin.settings'), can(v, 'settings.manage')],
  ];
  return (
    <div className="container-x pt-5 lg:pt-10 pb-20 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[230px_minmax(0,1fr)] gap-5 lg:gap-10">
      <TableLabels />
      <SideNav eyebrow={t('admin.title')} title="COSTUM TAILOR"
        items={[...nav.filter(([, , ok]) => ok).map(([href, label]) => ({ href: `/${locale}/admin${href}`, label, exact: href === '' })),
          ...(can(v, 'workshop.access') ? [{ href: `/${locale}/workshop`, label: `${t('nav.workshop')} →`, accent: true }] : [])]} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
