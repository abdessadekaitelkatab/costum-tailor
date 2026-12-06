import Link from 'next/link';
import { formatDate } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { getViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { bookAppointment } from '@/lib/actions/account';
import { ActionForm } from '@/components/forms';
import { NotConfigured, PageTitle } from '@/components/ui';

const KINDS = ['consultation', 'measurement', 'fitting', 'pickup'] as const;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default async function Appointments({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ day?: string; kind?: string; order?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await getViewer();
  const sb = await supabaseServer();
  const days = Array.from({ length: 21 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i + 1); return ymd(d); });
  const day = sp.day && days.includes(sp.day) ? sp.day : days[0];
  const kind = (KINDS as readonly string[]).includes(sp.kind ?? '') ? sp.kind! : 'consultation';
  const { data: slots } = sb ? await sb.rpc('available_slots', { p_day: day }) : { data: [] };
  const { data: orders } = sb && v ? await sb.from('orders').select('id,order_number').eq('customer_id', v.id).not('status', 'in', '(delivered,cancelled)') : { data: [] };
  const q = (o: Record<string, string>) => `?${new URLSearchParams({ day, kind, ...(sp.order ? { order: sp.order } : {}), ...o })}`;
  return (
    <div className="container-x max-w-4xl">
      <PageTitle eyebrow={t('nav.appointment')} title={t('appt.title')} lead={t('home.appointmentLead')} />
      <NotConfigured locale={locale} />
      <h2 className="label">{t('appt.kind')}</h2>
      <div className="flex flex-wrap gap-2">{KINDS.map((k) => <Link key={k} href={q({ kind: k })} className={`btn btn-sm ${k === kind ? 'btn-primary' : 'btn-ghost border-line'}`}>{t(`appt.${k}`)}</Link>)}</div>
      <h2 className="label mt-8">{t('appt.day')}</h2>
      <div className="flex gap-2 overflow-x-auto pb-2">{days.map((d) => (
        <Link key={d} href={q({ day: d })} className={`shrink-0 w-16 py-3 text-center border ${d === day ? 'bg-ink text-ivory border-ink' : 'hairline bg-white'}`}>
          <span className="block text-[11px] uppercase">{formatDate(d, locale, { weekday: 'short' })}</span><span className="block font-serif text-2xl">{Number(d.slice(8))}</span><span className="block text-[11px]">{formatDate(d, locale, { month: 'short' })}</span>
        </Link>
      ))}</div>
      <h2 className="label mt-8">{t('appt.slots')}</h2>
      {!v ? <p><Link className="underline" href={`/${locale}/login?next=/${locale}/appointments`}>{t('err.auth_required')}</Link></p>
        : slots?.length ? (
          <ActionForm action={bookAppointment} submit={t('appt.book')} pendingLabel={t('common.saving')}>
            <input type="hidden" name="locale" value={locale} /><input type="hidden" name="kind" value={kind} />
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">{(slots as string[]).map((s, i) => (
              <label key={s} className="border hairline bg-white py-3 text-center cursor-pointer has-[:checked]:bg-ink has-[:checked]:text-ivory"><input type="radio" name="slot" value={s} required defaultChecked={i === 0} className="sr-only" />{new Intl.DateTimeFormat('fr-MA', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }).format(new Date(s))}</label>
            ))}</div>
            {orders && orders.length > 0 && <div className="mt-5 max-w-sm"><label className="label" htmlFor="ord">{t('appt.order')}</label><select id="ord" name="order_id" defaultValue={sp.order ?? ''} className="field"><option value="">—</option>{orders.map((o) => <option key={o.id} value={o.id}>{o.order_number}</option>)}</select></div>}
            <div className="mt-5"><label className="label" htmlFor="note">{t('appt.note')}</label><textarea id="note" name="note" rows={2} maxLength={1000} className="field" /></div>
          </ActionForm>
        ) : <p className="text-stone">{t('appt.noSlots')}</p>}
    </div>
  );
}
