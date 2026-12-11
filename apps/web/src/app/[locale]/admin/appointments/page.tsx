import Link from 'next/link';
import { ATELIERS, formatDate, isAtelier } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, H } from '@/components/admin-bits';
import { Empty } from '@/components/ui';
import { updateAppointment } from '@/lib/actions/admin';

const STATUSES = ['booked', 'confirmed', 'completed', 'cancelled', 'no_show'] as const;
type Row = { id: string; kind: string; starts_at: string; status: string; customer_note: string | null; customer: { id: string; full_name: string | null; phone: string | null } | null; order: { id: string; order_number: string } | null };

export default async function AdminAppointments({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ past?: string; at?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requirePermission(locale, 'appointments.manage');
  const sb = (await supabaseServer())!;
  const past = sp.past === '1';
  const now = new Date().toISOString();
  let q = sb.from('appointments').select('id,kind,starts_at,status,customer_note,customer:profiles!appointments_customer_id_fkey(id,full_name,phone),order:orders(id,order_number)').limit(200);
  q = past ? q.lt('starts_at', now).order('starts_at', { ascending: false }) : q.gte('starts_at', now).order('starts_at');
  const { data } = await q;
  // each appointment belongs to a workshop (read apart, so the list still shows if the database is one step behind)
  const { data: me } = await sb.from('profiles').select('atelier').eq('id', v.id).maybeSingle();
  const mine = (me as { atelier?: string | null } | null)?.atelier;
  const at = sp.at === 'all' ? '' : isAtelier(sp.at) ? sp.at : isAtelier(mine) ? mine : '';
  const all = (data ?? []) as unknown as Row[];
  const { data: ats } = all.length ? await sb.from('appointments').select('id,atelier').in('id', all.map((a) => a.id)) : { data: [] };
  const atOf = new Map(((ats ?? []) as { id: string; atelier: string | null }[]).map((a) => [a.id, a.atelier]));
  const rows = at ? all.filter((a) => !atOf.get(a.id) || atOf.get(a.id) === at) : all;
  const link = (patch: Record<string, string>) => `?${new URLSearchParams({ ...(past ? { past: '1' } : {}), ...(sp.at ? { at: sp.at } : {}), ...patch })}`;
  const tz = 'Africa/Casablanca';
  const local = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: tz }).slice(0, 16).replace(' ', 'T');
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.appointments')} image="/models/atelier-boutique.webp" lead={t('pages.appointmentsLead')} />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <nav className="flex gap-2 text-sm">
          <Link href={`?${new URLSearchParams(sp.at ? { at: sp.at } : {})}`} className={`btn btn-sm ${past ? 'btn-ghost' : 'btn-primary'}`}>{t('admin.upcoming')}</Link>
          <Link href={link({ past: '1' })} className={`btn btn-sm ${past ? 'btn-primary' : 'btn-ghost'}`}>{t('admin.past')}</Link>
        </nav>
        <nav className="flex flex-wrap items-center gap-2" aria-label={t('work.atelier')}>
          {[['all', t('work.allAteliers')] as const, ...ATELIERS.map((a) => [a, t(`work.${a}`)] as const)].map(([k, label]) => {
            const on = k === 'all' ? !at : at === k;
            return <Link key={k} href={link({ at: k })} className={`rounded-full border px-3.5 py-1.5 text-sm transition ${on ? 'bg-ink text-ivory border-ink' : 'bg-white border-line hover:border-gold'}`}>{label}</Link>;
          })}
        </nav>
      </div>
      {rows.length === 0 ? <Empty>{t('account.noAppointments')}</Empty> : (
        <ul className="space-y-3">{rows.map((a) => (
          <li key={a.id} className="card p-4 grid md:grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
            <div className="text-sm">
              <p className="font-medium">{formatDate(a.starts_at, locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz })} · {t(`appt.${a.kind as 'fitting'}`)}{!at && isAtelier(atOf.get(a.id)) && <span className="text-stone font-normal"> · {t(`work.${atOf.get(a.id) as 'casablanca'}`)}</span>}</p>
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
