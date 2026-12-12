import { i18n } from '@/lib/i18n';
import { TableLabels } from '@/components/table-labels';
import { SideNav } from '@/components/side-nav';
import { requireViewer } from '@/lib/auth';
import { signOutAction } from '@/lib/actions/auth';
import { NotConfigured } from '@/components/ui';
import { isConfigured } from '@/lib/supabase/env';
import { supabaseServer } from '@/lib/supabase/server';

export default async function AccountLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  if (!isConfigured) return <div className="container-x py-20"><NotConfigured locale={locale} /></div>;
  const v = await requireViewer(locale, `/${locale}/account`);
  const sb = await supabaseServer();
  const { count: unread } = sb ? await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', v.id).is('read_at', null) : { count: 0 };
  const nav = [
    ['', t('account.overview')], ['/orders', t('account.orders')], ['/measurements', t('account.measurements')],
    ['/appointments', t('account.appointments')], ['/addresses', t('account.addresses')], ['/notifications', t('account.notifications')], ['/settings', t('account.settings')],
  ];
  return (
    <div className="container-x pt-5 lg:pt-10 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[240px_minmax(0,1fr)] gap-5 lg:gap-10">
      <TableLabels />
      <SideNav eyebrow={t('account.title')} title={v.full_name ?? v.email ?? ''}
        items={nav.map(([href, label]) => ({ href: `/${locale}/account${href}`, label, exact: href === '', badge: href === '/notifications' ? unread ?? 0 : 0 }))}
        footer={<form action={signOutAction}><input type="hidden" name="locale" value={locale} /><button className="text-xs uppercase tracking-[0.14em] text-ivory/60 hover:text-gold">{t('nav.signOut')}</button></form>} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
