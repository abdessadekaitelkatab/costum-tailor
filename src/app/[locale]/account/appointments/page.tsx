import Link from 'next/link';
import { formatDate } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { cancelAppointment } from '@/lib/actions/account';
import { Empty } from '@/components/ui';

export default async function MyAppointments({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const { data } = await sb.from('appointments').select('*, order:orders(order_number)').eq('customer_id', v.id).order('starts_at', { ascending: false });
  return (
    <div>
      <div className="flex flex-wrap justify-between items-end gap-4 mb-8"><h1 className="h-display text-4xl sm:text-5xl">{t('account.appointments')}</h1><Link href={`/${locale}/appointments`} className="btn btn-primary btn-sm">{t('appt.book')}</Link></div>
      {data?.length ? <ul className="divide-y hairline border-y hairline">{data.map((a) => (
        <li key={a.id} className="py-4 flex flex-wrap gap-4 justify-between items-center">
          <div><p className="font-medium">{t(`appt.${a.kind}` as 'appt.fitting')}</p><p className="text-sm text-stone">{formatDate(a.starts_at, locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' } as Intl.DateTimeFormatOptions)}{a.order?.order_number && ` · ${a.order.order_number}`}</p></div>
          <span className="badge">{a.status}</span>
          {['booked', 'confirmed'].includes(a.status) && new Date(a.starts_at) > new Date() && <form action={cancelAppointment}><input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={a.id} /><button className="text-sm text-danger underline">{t('account.cancelAppointment')}</button></form>}
        </li>
      ))}</ul> : <Empty>{t('account.noAppointments')}</Empty>}
    </div>
  );
}
