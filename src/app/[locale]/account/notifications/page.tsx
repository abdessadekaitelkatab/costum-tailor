import { formatDate, lt } from '@ct/shared';
import Link from 'next/link';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { markNotificationsRead } from '@/lib/actions/account';
import { Empty } from '@/components/ui';

export default async function Notifications({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const { data } = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(100);
  return (
    <div>
      <div className="flex justify-between items-end gap-4 mb-8"><h1 className="h-display text-4xl sm:text-5xl">{t('account.notifications')}</h1>
        <form action={markNotificationsRead}><input type="hidden" name="locale" value={locale} /><button className="btn btn-ghost btn-sm">{t('account.markRead')}</button></form></div>
      {data?.length ? <ul className="divide-y hairline border-y hairline">{data.map((n) => (
        <li key={n.id} className={`py-4 flex gap-4 ${n.read_at ? 'text-stone' : ''}`}>
          <span className={`mt-2 w-2 h-2 rounded-full shrink-0 ${n.read_at ? 'bg-line' : 'bg-gold'}`} />
          <div className="flex-1"><p className="font-medium">{lt(n.title, locale)} {n.data?.order_number && <Link className="underline font-normal" href={`/${locale}/account/orders/${n.data.order_number}`} dir="ltr">{n.data.order_number}</Link>}</p><p className="text-sm">{lt(n.body, locale)}</p></div>
          <time className="text-xs text-stone whitespace-nowrap">{formatDate(n.created_at, locale, { day: 'numeric', month: 'short' })}</time>
        </li>
      ))}</ul> : <Empty>{t('account.noNotifications')}</Empty>}
    </div>
  );
}
