import Link from 'next/link';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { signOutAction } from '@/lib/actions/auth';
import { NotConfigured } from '@/components/ui';
import { isConfigured } from '@/lib/supabase/env';

export default async function AccountLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  if (!isConfigured) return <div className="container-x py-20"><NotConfigured locale={locale} /></div>;
  const v = await requireViewer(locale, `/${locale}/account`);
  const nav = [
    ['', t('account.overview')], ['/orders', t('account.orders')], ['/measurements', t('account.measurements')], ['/designs', t('account.designs')],
    ['/appointments', t('account.appointments')], ['/addresses', t('account.addresses')], ['/notifications', t('account.notifications')], ['/settings', t('account.settings')],
  ];
  return (
    <div className="container-x pt-10 grid lg:grid-cols-[220px_1fr] gap-10">
      <aside>
        <p className="eyebrow">{t('account.title')}</p>
        <p className="font-serif text-2xl mt-2 break-words">{v.full_name ?? v.email}</p>
        <nav className="mt-6 flex lg:flex-col gap-1 overflow-x-auto text-sm">
          {nav.map(([href, label]) => <Link key={href} href={`/${locale}/account${href}`} className="px-3 py-2 hover:bg-ivory whitespace-nowrap">{label}</Link>)}
        </nav>
        <form action={signOutAction} className="mt-6"><input type="hidden" name="locale" value={locale} /><button className="text-sm text-stone underline">{t('nav.signOut')}</button></form>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
