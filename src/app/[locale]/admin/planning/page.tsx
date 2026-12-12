import Link from 'next/link';
import { ATELIERS, DONE_STATUSES, addDays, formatDate, isAtelier, shopDay, shopDayStartIso, weekStart } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { Icon } from '@/components/lux-icons';
import { PlanningWeek, type PlanEntry as Entry } from '@/components/planning-week';

type Who = { full_name: string | null; atelier?: string | null } | null;
type Ord = { id: string; order_number: string; status: string; atelier: string | null; service: string; fitting_at: string | null; estimated_completion: string | null; customer: Who };
type Appt = { id: string; kind: string; starts_at: string; status: string; order_id: string | null; customer: Who };

/** Week planning: fittings, deadlines and appointments, day by day, per workshop. */
export default async function Planning({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ w?: string; at?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requirePermission(locale, 'orders.view_all');
  const sb = (await supabaseServer())!;
  const today = shopDay();
  const ws = weekStart(/^\d{4}-\d{2}-\d{2}$/.test(sp.w ?? '') ? sp.w! : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const fromIso = shopDayStartIso(ws), toIso = shopDayStartIso(addDays(ws, 7));
  // staff see their own workshop first; "all" shows both
  const { data: me } = await sb.from('profiles').select('atelier').eq('id', v.id).maybeSingle();
  const mine = (me as { atelier?: string | null } | null)?.atelier;
  const at = sp.at === 'all' ? '' : isAtelier(sp.at) ? sp.at : isAtelier(mine) ? mine : '';

  const cols = 'id,order_number,status,atelier,service,fitting_at,estimated_completion,customer:profiles!orders_customer_id_fkey(full_name)';
  let fq = sb.from('orders').select(cols).gte('fitting_at', fromIso).lt('fitting_at', toIso).neq('status', 'cancelled').order('fitting_at').limit(300);
  let dq = sb.from('orders').select(cols).gte('estimated_completion', ws).lte('estimated_completion', days[6]!).neq('status', 'cancelled').order('estimated_completion').limit(300);
  if (at) { fq = fq.eq('atelier', at); dq = dq.eq('atelier', at); }
  const [{ data: fit }, { data: due }, { data: ap }] = await Promise.all([fq, dq,
    sb.from('appointments').select('id,kind,starts_at,status,order_id,customer:profiles!appointments_customer_id_fkey(full_name,atelier)').gte('starts_at', fromIso).lt('starts_at', toIso).not('status', 'in', '(cancelled,no_show)').order('starts_at').limit(300)]);

  const hm = (x: string) => formatDate(x, locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });
  const where = (o: { atelier: string | null }) => (!at && isAtelier(o.atelier) ? ` · ${t(`work.${o.atelier}`)}` : '');
  const entries: Entry[] = [
    ...((fit ?? []) as unknown as Ord[]).map((o) => ({ key: `f${o.id}`, day: shopDay(new Date(o.fitting_at!)), time: hm(o.fitting_at!), kind: 'fitting' as const, title: o.customer?.full_name ?? '—', meta: `${o.order_number}${where(o)}`, href: `/${locale}/admin/orders/${o.id}`, tone: o.status === 'delivered' ? 'done' as const : '' as const })),
    ...((due ?? []) as unknown as Ord[]).map((o) => {
      const open = !(DONE_STATUSES as readonly string[]).includes(o.status);
      return { key: `d${o.id}`, day: o.estimated_completion!, time: null, kind: 'due' as const, title: o.customer?.full_name ?? '—', meta: `${o.order_number}${o.service === 'retouche' ? ` · ${t('work.retouche')}` : ''}${where(o)}`, href: `/${locale}/admin/orders/${o.id}`,
        tone: o.status === 'delivered' ? 'done' as const : open && o.estimated_completion! < today ? 'late' as const : '' as const };
    }),
    ...((ap ?? []) as unknown as Appt[]).filter((a) => !at || !a.customer?.atelier || a.customer.atelier === at).map((a) => ({ key: `a${a.id}`, day: shopDay(new Date(a.starts_at)), time: hm(a.starts_at), kind: 'appt' as const, title: a.customer?.full_name ?? '—', meta: t(`appt.${a.kind}` as 'appt.fitting'),
      href: a.order_id ? `/${locale}/admin/orders/${a.order_id}` : `/${locale}/admin/appointments`, tone: a.status === 'completed' ? 'done' as const : '' as const })),
  ];
  const byDay = new Map(days.map((d) => [d, entries.filter((e) => e.day === d).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'))]));
  const link = (w: string, a = sp.at) => `?${new URLSearchParams({ w, ...(a ? { at: a } : {}) })}`;
  const counts = { fitting: entries.filter((e) => e.kind === 'fitting').length, due: entries.filter((e) => e.kind === 'due').length, appt: entries.filter((e) => e.kind === 'appt').length };

  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('due.planning')} image="/models/atelier-tailor.webp" lead={t('due.planningLead')} />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <nav className="flex items-center gap-2" aria-label={t('due.planning')}>
          <Link href={link(addDays(ws, -7))} className="icon-btn border border-line bg-white" aria-label={t('due.prevWeek')}><Icon name="arrow" size={16} className="rotate-180 rtl:rotate-0" /></Link>
          <p className="font-serif text-xl px-1">{t('due.weekOf', { date: formatDate(ws, locale, { day: 'numeric', month: 'long', year: 'numeric' }) })}</p>
          <Link href={link(addDays(ws, 7))} className="icon-btn border border-line bg-white" aria-label={t('due.nextWeek')}><Icon name="arrow" size={16} className="rtl:rotate-180" /></Link>
          {ws !== weekStart(today) && <Link href={link(today)} className="btn btn-ghost btn-sm">{t('due.thisWeek')}</Link>}
        </nav>
        <nav className="flex flex-wrap items-center gap-2" aria-label={t('work.atelier')}>
          {[['all', t('work.allAteliers')] as const, ...ATELIERS.map((a) => [a, t(`work.${a}`)] as const)].map(([k, label]) => {
            const on = k === 'all' ? !at : at === k;
            return <Link key={k} href={link(ws, k)} className={`rounded-full border px-3.5 py-1.5 text-sm transition ${on ? 'bg-ink text-ivory border-ink' : 'bg-white border-line hover:border-gold'}`}>{label}</Link>;
          })}
        </nav>
      </div>
      <p className="text-sm text-stone mb-4 flex flex-wrap gap-x-5 gap-y-1">
        <span><span className="num text-ink">{counts.fitting}</span> {t('due.fittings').toLowerCase()}</span>
        <span><span className="num text-ink">{counts.due}</span> {t('due.deadlines').toLowerCase()}</span>
        <span><span className="num text-ink">{counts.appt}</span> {t('due.appointments').toLowerCase()}</span>
      </p>
      <PlanningWeek locale={locale} days={days} today={today} byDay={byDay} />
    </div>
  );
}
