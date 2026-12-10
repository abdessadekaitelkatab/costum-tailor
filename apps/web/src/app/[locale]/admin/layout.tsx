import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Permission } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { TableLabels } from '@/components/table-labels';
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
    <div className="container-x pt-5 lg:pt-10 pb-20 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[200px_minmax(0,1fr)] gap-5 lg:gap-10">
      <TableLabels />
      <aside className="min-w-0">
        <p className="eyebrow">{t('admin.title')}</p>
        <nav className="mt-3 lg:mt-4 flex lg:flex-col gap-1 overflow-x-auto text-sm -mx-1 px-1 pb-1 snap-x" aria-label={t('admin.title')}>
          {nav.filter(([, , ok]) => ok).map(([href, label]) => <Link key={href} href={`/${locale}/admin${href}`} className="px-3 py-2 hover:bg-ivory whitespace-nowrap border hairline lg:border-0 bg-white lg:bg-transparent snap-start">{label}</Link>)}
          {can(v, 'workshop.access') && <Link href={`/${locale}/workshop`} className="px-3 py-2 hover:bg-ivory whitespace-nowrap text-gold-dark">{t('nav.workshop')} →</Link>}
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
