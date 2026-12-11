import Link from 'next/link';
import { formatDate } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, H } from '@/components/admin-bits';
import { Empty } from '@/components/ui';
import { updateAppointment } from '@/lib/actions/admin';

const STATUSES = ['booked', 'confirmed', 'completed', 'cancelled', 'no_show'] as const;
type Row = { id: string; kind: string; starts_at: string; status: string; customer_note: string | null; customer: { id: string; full_name: string | null; phone: string | null } | null; order: { id: string; order_number: string } | null };

export default async function AdminAppointments({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ past?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  await requirePermission(locale, 'appointments.manage');
  const sb = (await supabaseServer())!;
  const past = sp.past === '1';
  const now = new Date().toISOString();
  let q = sb.from('appointments').select('id,kind,starts_at,status,customer_note,customer:profiles!appointments_customer_id_fkey(id,full_name,phone),order:orders(id,order_number)').limit(200);
  q = past ? q.lt('starts_at', now).order('starts_at', { ascending: false }) : q.gte('starts_at', now).order('starts_at');
  const { data } = await q;
  const rows = (data ?? []) as unknown as Row[];
  const tz = 'Africa/Casablanca';
  const local = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: tz }).slice(0, 16).replace(' ', 'T');
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.appointments')} image="/models/atelier-boutique.webp" lead={t('pages.appointmentsLead')} />
      <nav className="flex gap-2 mb-6 text-sm">
        <Link href="?" className={`btn btn-sm ${past ? 'btn-ghost' : 'btn-primary'}`}>{t('admin.upcoming')}</Link>
        <Link href="?past=1" className={`btn btn-sm ${past ? 'btn-primary' : 'btn-ghost'}`}>{t('admin.past')}</Link>
      </nav>
      {rows.length === 0 ? <Empty>{t('account.noAppointments')}</Empty> : (
        <ul className="space-y-3">{rows.map((a) => (
          <li key={a.id} className="card p-4 grid md:grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
            <div className="text-sm">
              <p className="font-medium">{formatDate(a.starts_at, locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz })} · {t(`appt.${a.kind as 'fitting'}`)}</p>
              <p className="text-stone">{a.customer?.full_name ?? '—'}{a.customer?.phone && <> · <span dir="ltr">{a.customer.phone}</span></>}{a.order && <> · <Link className="link-u" dir="ltr" href={`/${locale}/admin/orders/${a.order.id}`}>{a.order.order_number}</Link></>}</p>
              {a.customer_note && <p className="mt-1">“{a.customer_note}”</p>}
            </div>
            <form action={updateAppointment} className="flex flex-wrap gap-2 items-center">
              <H locale={locale} /><input type="hidden" name="id" value={a.id} />
              <select name="status" defaultValue={a.status} className="field !min-h-9 text-sm w-36" aria-label={t('common.status')}>{STATUSES.map((s) => <option key={s} value={s}>{t(`admin.as_${s}`)}</option>)}</select>
              <input type="datetime-local" name="starts_at" defaultValue={local(a.starts_at)} aria-label={t('admin.reschedule')} className="field !min-h-9 text-sm w-52" />
              <button className="btn btn-ghost btn-sm">{t('common.save')}</button>
            </form>
          </li>
        ))}</ul>
      )}
    </div>
  );
}
