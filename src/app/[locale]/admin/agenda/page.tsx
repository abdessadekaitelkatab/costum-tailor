import Link from 'next/link';
import { ATELIERS, DONE_STATUSES, addDays, daysBetween, formatDate, isAtelier, shopDay, shopDayStartIso, shopTime } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { ChipNav } from '@/components/chip-nav';

type Who = { full_name: string | null } | null;
type Ord = { id: string; order_number: string; atelier: string | null; service: string; fitting_at: string | null; due_at: string | null; estimated_completion: string | null; customer: Who };
type Appt = { id: string; starts_at: string; atelier: string | null; customer: Who };
interface Row { key: string; day: string; time: string | null; client: string; meta: string; href: string }

const AHEAD_DAYS = 90, MAX = 300;
const COLOR = {
  fitting: { bar: 'border-t-fit', head: 'text-fit', count: 'bg-fit', row: 'border-s-fit', day: 'bg-fit/12 text-fit', near: 'bg-fit text-white' },
  due: { bar: 'border-t-due', head: 'text-due', count: 'bg-due', row: 'border-s-due', day: 'bg-due/10 text-due', near: 'bg-due text-white' },
} as const;

/** Fittings (green) and deadlines (red) of the open orders, side by side, nearest first; late deadlines on top. */
export default async function Agenda({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ at?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requirePermission(locale, 'orders.view_all');
  const sb = (await supabaseServer())!;
  const today = shopDay(), last = addDays(today, AHEAD_DAYS);
  // staff see their own workshop first; "all" shows both
  const { data: me } = await sb.from('profiles').select('atelier').eq('id', v.id).maybeSingle();
  const mine = (me as { atelier?: string | null } | null)?.atelier;
  const at = sp.at === 'all' ? '' : isAtelier(sp.at) ? sp.at : isAtelier(mine) ? mine : '';

  const closed = `(${DONE_STATUSES.join(',')})`, from = shopDayStartIso(today), to = shopDayStartIso(addDays(last, 1));
  const cols = 'id,order_number,atelier,service,fitting_at,due_at,estimated_completion,customer:profiles!orders_customer_id_fkey(full_name)';
  let fq = sb.from('orders').select(cols).gte('fitting_at', from).lt('fitting_at', to).not('status', 'in', closed).order('fitting_at').limit(MAX);
  let dq = sb.from('orders').select(cols).lte('estimated_completion', last).not('status', 'in', closed).order('estimated_completion').limit(MAX);
  let aq = sb.from('appointments').select('id,starts_at,atelier,customer:profiles!appointments_customer_id_fkey(full_name)').eq('kind', 'fitting').is('order_id', null).in('status', ['booked', 'confirmed']).gte('starts_at', from).lt('starts_at', to).order('starts_at').limit(MAX);
  if (at) { const or = `atelier.eq.${at},atelier.is.null`; fq = fq.or(or); dq = dq.or(or); aq = aq.or(or); }
  const [{ data: fit }, { data: due }, { data: appts }] = await Promise.all([fq, dq, aq]);

  const hm = (x: string) => { const { h, m } = shopTime(new Date(x)); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
  const where = (a: string | null) => (!at && isAtelier(a) ? ` · ${t(`work.${a}`)}` : '');
  const meta = (o: Ord) => `${o.order_number}${o.service === 'retouche' ? ` · ${t('work.retouche')}` : ''}${where(o.atelier)}`;
  const fittings: Row[] = [
    ...((fit ?? []) as unknown as Ord[]).map((o) => ({ key: o.id, day: shopDay(new Date(o.fitting_at!)), time: hm(o.fitting_at!), client: o.customer?.full_name ?? '—', meta: meta(o), href: `/${locale}/admin/orders/${o.id}` })),
    ...((appts ?? []) as unknown as Appt[]).map((a) => ({ key: a.id, day: shopDay(new Date(a.starts_at)), time: hm(a.starts_at), client: a.customer?.full_name ?? '—', meta: `${t('due.apptTag')}${where(a.atelier)}`, href: `/${locale}/admin/appointments` })),
  ].sort((a, b) => `${a.day}${a.time}`.localeCompare(`${b.day}${b.time}`));
  const deadlines: Row[] = ((due ?? []) as unknown as Ord[]).map((o) => {
    // midnight = only a day was given
    const time = o.due_at && shopDay(new Date(o.due_at)) === o.estimated_completion ? hm(o.due_at) : null;
    return { key: o.id, day: o.estimated_completion!, time: time === '00:00' ? null : time, client: o.customer?.full_name ?? '—', meta: meta(o), href: `/${locale}/admin/orders/${o.id}` };
  });

  const dayLabel = (d: string) => d < today ? t('due.lateBy', { n: daysBetween(d, today) }) : d === today ? t('due.dueToday') : d === addDays(today, 1) ? t('rappel.tomorrow') : formatDate(d, locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const column = (kind: 'fitting' | 'due', title: string, rows: Row[], none: string) => {
    const c = COLOR[kind];
    return (
      <section className={`card border-t-4 ${c.bar} overflow-hidden`} aria-label={title}>
        <h2 className={`flex items-center gap-3 px-5 py-4 border-b border-line font-serif text-2xl ${c.head}`}>{title}
          <span className={`num ms-auto inline-flex min-w-7 h-7 px-2 items-center justify-center rounded-full text-white text-[13px] font-sans font-semibold ${c.count}`}>{rows.length}</span></h2>
        {rows.length === 0 ? <p className="px-5 py-8 text-sm text-stone">{none}</p> : (
          <ul className="divide-y divide-line">{rows.map((r) => (
            <li key={r.key}><Link href={r.href} className={`flex items-center gap-3 border-s-4 ${c.row} ps-4 pe-5 py-3 hover:bg-[#FBF7F0]`}>
              <span className="min-w-0 flex-1"><span className="block font-medium truncate">{r.client}</span><span className="block text-xs text-stone truncate"><bdi>{r.meta}</bdi></span></span>
              <span className="shrink-0 text-end"><span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${r.day <= today ? c.near : c.day}`}>{dayLabel(r.day)}</span>{r.time && <span className="num block text-sm mt-0.5" dir="ltr">{r.time}</span>}</span>
            </Link></li>
          ))}</ul>
        )}
      </section>
    );
  };

  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('rappel.page')} image="/models/atelier-tape.webp" lead={t('rappel.pageLead')} />
      <div className="mb-5"><ChipNav label={t('work.atelier')} items={[['all', t('work.allAteliers')] as const, ...ATELIERS.map((a) => [a, t(`work.${a}`)] as const)].map(([k, label]) => ({ key: k, href: `?at=${k}`, label, on: k === 'all' ? !at : at === k }))} /></div>
      <div className="grid gap-5 md:grid-cols-2 items-start">
        {column('fitting', t('due.fittings'), fittings, t('rappel.noFitting'))}
        {column('due', t('due.deadlines'), deadlines, t('rappel.noDue'))}
      </div>
    </div>
  );
}
