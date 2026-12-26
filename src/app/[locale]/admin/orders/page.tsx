import Link from 'next/link';
import { ChipRow } from '@/components/chip-row';
import { ATELIERS, DONE_STATUSES, DUE_VIEWS, SERVICES, daysBetween, formatDate, formatMoney, isAtelier, isDueView, isService, lt, shopDay, type DueView } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { OrdersTable } from '@/components/orders-table';
import { Icon } from '@/components/lux-icons';
import { FilterForm } from '@/components/lux-ui';
import { withDueView } from '@/lib/deadlines';
import { waNumber } from '@/lib/phone';

type Row = { id: string; order_number: string; status: string; atelier: string | null; service: string; make: string | null; retouche_lines: unknown[]; total: number; amount_paid: number; amount_refunded: number; created_at: string; estimated_completion: string | null; payment_method: string; customer: { full_name: string | null; email: string | null; phone: string | null } | null; items: { id: string }[]; ready_at?: string | null };
const PAGE = 50;

export default async function AdminOrders({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string; page?: string; at?: string; svc?: string; d?: string; g?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requirePermission(locale, 'orders.view_all');
  const sb = (await supabaseServer())!;
  const page = Math.max(1, Number(sp.page) || 1);
  const { data: statuses } = await sb.from('order_statuses').select('code,name').order('sort');
  const at = isAtelier(sp.at) ? sp.at : '', svc = isService(sp.svc) ? sp.svc : '';
  const dv: DueView | '' = isDueView(sp.d) ? sp.d : '';
  const today = shopDay();
  const grp = (sp.g ?? '').trim().slice(0, 80);
  let q = sb.from('orders').select(`id,order_number,status,atelier,service,make,retouche_lines,total,amount_paid,amount_refunded,created_at,estimated_completion,payment_method,customer:profiles!orders_customer_id_fkey(full_name,email,phone),items:order_items(id)${dv === 'ready' ? ',ready_at' : ''}`, { count: 'exact' });
  q = dv === 'ready' ? q.order('ready_at', { ascending: true, nullsFirst: false }) : dv ? q.order('estimated_completion', { ascending: true }) : q.order('created_at', { ascending: false });
  q = q.range((page - 1) * PAGE, page * PAGE - 1);
  if (sp.status && statuses?.some((s) => s.code === sp.status)) q = q.eq('status', sp.status);
  if (at) q = q.eq('atelier', at);
  if (svc) q = q.eq('service', svc);
  if (dv) q = withDueView(q, dv, today);
  if (grp) q = q.eq('group_label', grp);
  // how many orders sit in each deadline view (same workshop / service filters)
  const counts = Object.fromEntries(await Promise.all(DUE_VIEWS.map(async (k) => {
    let c = sb.from('orders').select('id', { count: 'exact', head: true });
    if (at) c = c.eq('atelier', at);
    if (svc) c = c.eq('service', svc);
    const { count: n } = await withDueView(c, k, today);
    return [k, n ?? 0] as const;
  }))) as Record<DueView, number>;
  const term = (sp.q ?? '').trim().slice(0, 60);
  if (term) {
    const safe = term.replace(/[%,()]/g, ' ');
    const { data: people } = await sb.from('profiles').select('id').or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%`).limit(50);
    const ids = (people ?? []).map((p) => p.id);
    // a group name typed in the search finds the whole party (looked up apart: older databases have no group column)
    const { data: inGroup } = await sb.from('orders').select('id').ilike('group_label', `%${safe}%`).limit(200);
    const gids = (inGroup ?? []).map((o) => o.id as string);
    const ors = [`order_number.ilike.%${safe}%`, ...(ids.length ? [`customer_id.in.(${ids.join(',')})`] : []), ...(gids.length ? [`id.in.(${gids.join(',')})`] : [])];
    q = q.or(ors.join(','));
  }
  const { data, count } = await q;
  const rows = (data ?? []) as unknown as Row[];
  const { data: gl } = rows.length ? await sb.from('orders').select('id,group_label').in('id', rows.map((r) => r.id)).not('group_label', 'is', null) : { data: [] };
  const groupOf = new Map(((gl ?? []) as { id: string; group_label: string }[]).map((g) => [g.id, g.group_label]));
  // the whole group at a glance when the list is filtered on it
  const { data: gAll } = grp ? await sb.from('orders').select('total,amount_paid,amount_refunded').eq('group_label', grp).neq('status', 'cancelled') : { data: null };
  const gSum = gAll ? { n: gAll.length, total: gAll.reduce((a, o) => a + Number(o.total), 0), rest: gAll.reduce((a, o) => a + Math.max(0, Number(o.total) - (Number(o.amount_paid) - Number(o.amount_refunded))), 0) } : null;
  const st = statuses ?? [];
  const keep = { ...(sp.status ? { status: sp.status } : {}), ...(term ? { q: term } : {}), ...(at ? { at } : {}), ...(svc ? { svc } : {}), ...(grp ? { g: grp } : {}) };
  const qs = (p: number) => `?${new URLSearchParams({ ...keep, ...(dv ? { d: dv } : {}), page: String(p) })}`;
  const viewHref = (k: DueView | '') => `?${new URLSearchParams({ ...keep, ...(k ? { d: k } : {}) })}`;
  const fmt = (d: string) => formatDate(d, locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const tone = (c: string) => (c === 'cancelled' ? 'danger' : ['ready', 'shipped', 'delivered'].includes(c) ? 'ok' : c === 'received' ? 'new' : '') as 'ok' | 'danger' | 'new' | '';
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.orders')} image="/models/atelier-tailor.webp" lead={t('pages.ordersLead', { n: count ?? 0 })}>
        <a className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href={`/api/admin/export?${new URLSearchParams({ kind: 'orders', locale, ...(sp.status ? { status: sp.status } : {}), ...(at ? { at } : {}), ...(svc ? { svc } : {}), ...(dv ? { d: dv } : {}), ...(grp ? { g: grp } : {}) })}`}>{t('admin.exportCsv')}</a>
      </AdminHeader>
      <ChipRow className="mb-4" label={t('due.watch')}>
        {(['', ...DUE_VIEWS] as const).map((k) => {
          const on = dv === k, n = k ? counts[k] : null, alarm = (k === 'late' || k === 'ready') && !!n;
          return (
            <Link key={k || 'all'} href={viewHref(k)} aria-current={on ? 'page' : undefined}
              className={`inline-flex items-center gap-2 rounded-full border px-3 sm:px-3.5 py-1.5 text-[13px] sm:text-sm transition ${on ? 'bg-ink text-ivory border-ink' : 'bg-white border-line hover:border-gold'}`}>
              {k ? t(`due.${k}`) : t('due.all')}
              {n != null && <span className={`num text-xs rounded-full px-2 py-0.5 ${alarm ? (k === 'late' ? 'bg-danger text-ivory' : 'bg-gold text-ink') : on ? 'bg-ivory/15' : 'bg-[#F3EEE6]'}`}>{n}</span>}
            </Link>
          );
        })}
      </ChipRow>
      {grp && (
        <div className="card !shadow-none p-4 sm:p-5 mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm border-gold/50">
          <p><span className="label !mb-0 me-2">{t('piece.group')}</span><span className="font-serif text-xl">{grp}</span></p>
          {gSum && <p className="text-stone">{t('piece.groupOrders', { n: gSum.n })}<> · {t('piece.groupTotal')} <span className="num text-ink">{formatMoney(gSum.total, locale)}</span> · {t('piece.groupRest')} <span className={`num ${gSum.rest > 0 ? 'text-danger' : 'text-ok'}`}>{formatMoney(gSum.rest, locale)}</span></></p>}
          <Link className="link-u text-xs ms-auto" href={`?${new URLSearchParams(Object.fromEntries(Object.entries(keep).filter(([k]) => k !== 'g')))}`}>{t('piece.groupClear')}</Link>
        </div>
      )}
      <FilterForm className="card !shadow-none p-4 sm:p-5 mb-5 grid gap-3 sm:gap-4 grid-cols-2 md:grid-cols-3 2xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto] items-end">
        {dv && <input type="hidden" name="d" value={dv} />}
        {grp && <input type="hidden" name="g" value={grp} />}
        <div className="col-span-2 md:col-span-3 2xl:col-span-1"><label className="label" htmlFor="f-q">{t('common.search')}</label>
          <div className="relative"><Icon name="search" size={17} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-stone pointer-events-none" />
            <input id="f-q" name="q" type="search" defaultValue={term} placeholder={t('admin.searchOrders')} className="field !min-h-11 !ps-10" /></div></div>
        <div className="col-span-2 md:col-span-1"><label className="label" htmlFor="f-st">{t('common.status')}</label>
          <select id="f-st" name="status" defaultValue={sp.status ?? ''} className="field !min-h-11"><option value="">{t('admin.filterStatus')}</option>{st.map((x) => <option key={x.code} value={x.code}>{lt(x.name, locale)}</option>)}</select></div>
        <div><label className="label" htmlFor="f-at">{t('work.atelier')}</label>
          <select id="f-at" name="at" defaultValue={at} className="field !min-h-11"><option value="">{t('clients.filterAll')}</option>{ATELIERS.map((a) => <option key={a} value={a}>{t(`work.${a}`)}</option>)}</select></div>
        <div><label className="label" htmlFor="f-svc">{t('work.service')}</label>
          <select id="f-svc" name="svc" defaultValue={svc} className="field !min-h-11"><option value="">{t('work.allServices')}</option>{SERVICES.map((a) => <option key={a} value={a}>{t(`work.${a}`)}</option>)}</select></div>
        <div className="col-span-2 md:col-span-3 2xl:col-span-1 flex gap-2 md:justify-end">
          <button className="btn btn-primary btn-sm !min-h-11 flex-1 md:flex-none md:px-8">{t('common.filter')}</button>
          {(term || sp.status || at || svc || dv || grp) && <Link href="?" className="btn btn-ghost btn-sm !min-h-11 flex-1 md:flex-none md:px-8">{t('common.reset')}</Link>}
        </div>
      </FilterForm>
      {rows.length === 0 ? <div className="empty-state"><Icon name="orders" size={26} className="text-gold" /><p className="font-serif text-2xl">{t('pages.noOrders')}</p><p className="text-sm text-stone">{t('pages.noOrdersLead')}</p></div> : (
        <OrdersTable locale={locale} canDelete={can(v, 'employees.manage')} rows={rows.map((o) => {
          const rest = Math.max(0, o.total - (o.amount_paid - o.amount_refunded));
          const open = !(DONE_STATUSES as readonly string[]).includes(o.status);
          const left = o.estimated_completion ? daysBetween(today, o.estimated_completion) : null;
          const waiting = o.status === 'ready' || o.status === 'shipped';
          const since = waiting && o.ready_at ? daysBetween(shopDay(new Date(o.ready_at)), today) : null;
          const dueNote = since != null ? (since > 0 ? t('due.readySince', { n: since }) : t('due.readyToday'))
            : open && left != null && left < 0 ? t('due.lateBy', { n: -left }) : left === 0 && o.status !== 'delivered' && o.status !== 'cancelled' ? t('due.dueToday') : undefined;
          const dueTone = since != null ? 'ready' as const : open && left != null && left < 0 ? 'late' as const : dueNote ? 'today' as const : undefined;
          const n = waiting ? waNumber(o.customer?.phone) : null;
          const remind = n ? `https://wa.me/${n}?text=${encodeURIComponent(t('due.remindMsg', { name: o.customer?.full_name ?? '', order: o.order_number, balance: formatMoney(rest, locale) }))}` : undefined;
          const g = groupOf.get(o.id);
          return { group: g, groupHref: g ? `?${new URLSearchParams({ g })}` : undefined, dueNote, dueTone, remind, id: o.id, number: o.order_number, customer: o.customer?.full_name ?? '—', contact: o.customer?.email ?? '', statusLabel: lt(st.find((x) => x.code === o.status)?.name, locale) || o.status, statusTone: tone(o.status),
            items: o.service === 'retouche' ? o.retouche_lines.length : o.items.length, placed: fmt(o.created_at),
            work: [isAtelier(o.atelier) ? t(`work.${o.atelier}`) : '', o.service === 'retouche' ? t('work.retouche') : `${t('work.costumeShort')}${o.make === 'handmade' || o.make === 'machine' ? ` · ${t(`work.${o.make}`)}` : ''}`].filter(Boolean).join(' · '), due: o.estimated_completion ? fmt(o.estimated_completion) : '—', total: formatMoney(o.total, locale), rest: rest > 0 ? formatMoney(rest, locale) : t('cash.settled'), restOpen: rest > 0 };
        })} />
      )}
      {(count ?? 0) > PAGE && (
        <nav className="flex justify-between mt-6 text-sm">
          {page > 1 ? <Link className="btn btn-ghost btn-sm" href={qs(page - 1)}>{t('common.previous')}</Link> : <span />}
          {page * PAGE < (count ?? 0) && <Link className="btn btn-ghost btn-sm" href={qs(page + 1)}>{t('common.next')}</Link>}
        </nav>
      )}
    </div>
  );
}
