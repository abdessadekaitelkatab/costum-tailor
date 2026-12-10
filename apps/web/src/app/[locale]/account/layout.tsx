import Link from 'next/link';
import { i18n } from '@/lib/i18n';
import { TableLabels } from '@/components/table-labels';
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
    <div className="container-x pt-5 lg:pt-10 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[220px_minmax(0,1fr)] gap-5 lg:gap-10">
      <TableLabels />
      <aside className="min-w-0">
        <p className="eyebrow">{t('account.title')}</p>
        <p className="font-serif text-xl lg:text-2xl mt-1 lg:mt-2 break-words">{v.full_name ?? v.email}</p>
        <nav className="mt-3 lg:mt-6 flex lg:flex-col gap-1 overflow-x-auto text-sm -mx-1 px-1 pb-1 snap-x">
          {nav.map(([href, label]) => <Link key={href} href={`/${locale}/account${href}`} className="px-3 py-2 hover:bg-ivory whitespace-nowrap border hairline lg:border-0 bg-white lg:bg-transparent snap-start">{label}{href === '/notifications' && (unread ?? 0) > 0 && <span className="ms-2 inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-gold text-ink text-[11px] font-medium">{unread}</span>}</Link>)}
        </nav>
        <form action={signOutAction} className="mt-3 lg:mt-6"><input type="hidden" name="locale" value={locale} /><button className="text-sm text-stone underline">{t('nav.signOut')}</button></form>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
