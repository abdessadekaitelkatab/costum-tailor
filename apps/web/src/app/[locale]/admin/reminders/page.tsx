import Link from 'next/link';
import { ATELIERS, LOCALES, SERVICES, LOYALTY_TIERS, addDays, daysToBirthday, formatDate, formatMoney, isAtelier, makeT, shopDay, shopDayStartIso, type Locale } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { Icon } from '@/components/lux-icons';
import { WaSend } from '@/components/wa-send';
import { CampaignList } from '@/components/campaign-list';
import { waNumber } from '@/lib/phone';
import { CAMPAIGN_MONTHS, campaignFilter, loadCampaign } from '@/lib/reminders';

const TABS = ['today', 'birthdays', 'reviews', 'campaign'] as const;
type Tab = (typeof TABS)[number];
type Who = { full_name: string | null; phone: string | null; locale: string | null } | null;
type Ord = { id: string; order_number: string; atelier: string | null; customer_id: string; fitting_at?: string | null; ready_at?: string | null; total: number; amount_paid: number; amount_refunded: number; deposit_required: number; customer: Who };
interface Line { key: string; customerId: string; orderId: string | null; kind: string; name: string; href: string; meta: string; wa: string | null; msg: string; sent: string | null; noLink?: boolean }

/** Messages to send today (WhatsApp, one click per client, each one noted so nobody sends it twice). */
export default async function Reminders({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string; at?: string; svc?: string; tier?: string; months?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requirePermission(locale, 'customers.view');
  const sb = (await supabaseServer())!;
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? sp.tab as Tab : 'today';
  const today = shopDay();
  const { data: me } = await sb.from('profiles').select('atelier').eq('id', v.id).maybeSingle();
  const mine = (me as { atelier?: string | null } | null)?.atelier;
  const at = sp.at === 'all' ? '' : isAtelier(sp.at) ? sp.at : isAtelier(mine) ? mine : '';
  const canOrders = can(v, 'orders.view_all');

  // what was already sent in the last 30 days
  const { data: logs } = await sb.from('reminder_log').select('kind,customer_id,order_id,sent_at').gte('sent_at', new Date(Date.now() - 30 * 864e5).toISOString()).order('sent_at', { ascending: false }).limit(3000);
  const sentAt = new Map<string, string>();
  for (const l of (logs ?? []) as { kind: string; customer_id: string; order_id: string | null; sent_at: string }[]) {
    const k = `${l.kind}:${l.order_id ?? l.customer_id}`;
    if (!sentAt.has(k)) sentAt.set(k, l.sent_at);
  }
  const sentLabel = (kind: string, id: string) => { const s = sentAt.get(`${kind}:${id}`); return s ? t('remind.sent', { date: formatDate(s, locale, { day: 'numeric', month: 'short' }) }) : null; };
  // the message goes out in the client's own language
  const tc = (l: string | null | undefined) => makeT((LOCALES as string[]).includes(l ?? '') ? l as Locale : locale);
  const first = (n: string | null | undefined) => (n ?? '').split(' ')[0] ?? '';
  const where = (a: string | null) => (!at && isAtelier(a) ? t(`work.${a}`) : '');
  const ordLine = (o: Ord, kind: string, msg: string, extra: string): Line => {
    const n = waNumber(o.customer?.phone);
    return { key: `${kind}${o.id}`, customerId: o.customer_id, orderId: o.id, kind, name: o.customer?.full_name ?? '—', href: `/${locale}/admin/orders/${o.id}`,
      meta: [o.order_number, extra, where(o.atelier)].filter(Boolean).join(' · '), wa: n, msg, sent: sentLabel(kind, o.id) };
  };
  const ordCols = 'id,order_number,atelier,customer_id,total,amount_paid,amount_refunded,deposit_required,customer:profiles!orders_customer_id_fkey(full_name,phone,locale)';

  let sections: { title: string; lead: string; lines: Line[] }[] = [];
  let reviewMissing = false;
  if (tab === 'today' && canOrders) {
    const hm = (x: string, l: Locale) => formatDate(x, l, { weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });
    let fq = sb.from('orders').select(`${ordCols},fitting_at`).gte('fitting_at', shopDayStartIso(addDays(today, 1))).lt('fitting_at', shopDayStartIso(addDays(today, 2))).not('status', 'in', '(cancelled,delivered)').order('fitting_at').limit(200);
    let rq = sb.from('orders').select(`${ordCols},ready_at`).in('status', ['ready', 'shipped']).lte('ready_at', new Date(Date.now() - 3 * 864e5).toISOString()).order('ready_at').limit(200);
    let dq = sb.from('orders').select(ordCols).not('status', 'in', '(ready,shipped,delivered,cancelled)').gt('deposit_required', 0).order('created_at', { ascending: false }).limit(500);
    if (at) { fq = fq.eq('atelier', at); rq = rq.eq('atelier', at); dq = dq.eq('atelier', at); }
    const [{ data: fit }, { data: ready }, { data: dep }] = await Promise.all([fq, rq, dq]);
    const fits = ((fit ?? []) as unknown as Ord[]).map((o) => { const l = (o.customer?.locale ?? locale) as Locale, tt = tc(l);
      return ordLine(o, 'fitting', tt('remind.fittingMsg', { name: first(o.customer?.full_name), date: hm(o.fitting_at!, (LOCALES as string[]).includes(l) ? l : locale) }), hm(o.fitting_at!, locale)); });
    const readies = ((ready ?? []) as unknown as Ord[]).map((o) => {
      const rest = Math.max(0, o.total - (o.amount_paid - o.amount_refunded)), days = Math.max(3, Math.round((Date.now() - new Date(o.ready_at!).getTime()) / 864e5));
      return ordLine(o, 'ready', tc(o.customer?.locale)('due.remindMsg', { name: first(o.customer?.full_name), order: o.order_number, balance: formatMoney(rest, locale) }), t('due.readySince', { n: days }));
    });
    const deps = ((dep ?? []) as unknown as Ord[]).filter((o) => o.amount_paid - o.amount_refunded < o.deposit_required).map((o) => {
      const miss = o.deposit_required - (o.amount_paid - o.amount_refunded);
      return ordLine(o, 'deposit', tc(o.customer?.locale)('remind.depositMsg', { name: first(o.customer?.full_name), order: o.order_number, amount: formatMoney(miss, locale) }), formatMoney(miss, locale));
    });
    sections = [
      { title: t('remind.fittings'), lead: t('remind.fittingsLead'), lines: fits },
      { title: t('remind.ready'), lead: t('remind.readyLead'), lines: readies },
      { title: t('remind.deposits'), lead: t('remind.depositsLead'), lines: deps },
    ];
  } else if (tab === 'birthdays') {
    let q = sb.from('profiles').select('id,full_name,phone,locale,birthday,atelier').eq('role', 'customer').eq('marketing_consent', true).not('birthday', 'is', null).limit(5000);
    if (at) q = q.eq('atelier', at);
    const { data } = await q;
    const rows = ((data ?? []) as { id: string; full_name: string | null; phone: string | null; locale: string | null; birthday: string; atelier: string | null }[])
      .map((p) => ({ p, d: daysToBirthday(p.birthday, today) })).filter((x) => x.d <= 7).sort((a, b) => a.d - b.d);
    sections = [{ title: t('remind.birthdays'), lead: t('remind.birthdaysLead'), lines: rows.map(({ p, d }) => ({
      key: `b${p.id}`, customerId: p.id, orderId: null, kind: 'birthday', name: p.full_name ?? '—', href: `/${locale}/admin/customers/${p.id}`,
      meta: [formatDate(p.birthday, locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }), d === 0 ? t('remind.todayBday') : t('remind.inDays', { n: d }), where(p.atelier)].filter(Boolean).join(' · '),
      wa: waNumber(p.phone), msg: tc(p.locale)('remind.birthdayMsg', { name: first(p.full_name) }), sent: sentLabel('birthday', p.id) })) }];
  } else if (tab === 'reviews' && canOrders) {
    const [{ data: hist }, { data: links }] = await Promise.all([
      sb.from('production_status_history').select('order_id,created_at').eq('to_status', 'delivered').gte('created_at', new Date(Date.now() - 14 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(500),
      sb.from('settings').select('value').eq('key', 'review_links').maybeSingle(),
    ]);
    const review = ((links as { value?: Record<string, string> } | null)?.value ?? {}) as Record<string, string>;
    const when = new Map<string, string>();
    for (const h of (hist ?? []) as { order_id: string; created_at: string }[]) if (!when.has(h.order_id)) when.set(h.order_id, h.created_at);
    let orders: Ord[] = [];
    if (when.size) {
      let q = sb.from('orders').select(ordCols).in('id', [...when.keys()]).eq('status', 'delivered');
      if (at) q = q.eq('atelier', at);
      orders = ((await q).data ?? []) as unknown as Ord[];
    }
    const lines = orders.sort((a, b) => (when.get(b.id) ?? '').localeCompare(when.get(a.id) ?? '')).map((o) => {
      const link = isAtelier(o.atelier) ? (review[o.atelier] ?? '').trim() : '';
      if (!link) reviewMissing = true;
      const l = ordLine(o, 'review', tc(o.customer?.locale)('remind.reviewMsg', { name: first(o.customer?.full_name), link }), formatDate(when.get(o.id)!, locale, { day: 'numeric', month: 'short' }));
      return link ? l : { ...l, noLink: true };
    });
    sections = [{ title: t('remind.reviews'), lead: t('remind.reviewsLead'), lines }];
  }

  const f = campaignFilter(sp, at);
  const campaign = tab === 'campaign' ? await loadCampaign(sb, f) : [];
  const link = (patch: Record<string, string>) => {
    const q: Record<string, string> = { tab, ...(sp.at ? { at: sp.at } : {}), ...patch };
    if (q.tab === 'today') delete q.tab;
    return `?${new URLSearchParams(q)}`;
  };
  const exportHref = `/api/admin/export?${new URLSearchParams({ kind: 'campaign', locale, at: f.at || 'all', ...(f.svc ? { svc: f.svc } : {}), ...(f.tier ? { tier: f.tier } : {}), ...(f.months ? { months: String(f.months) } : {}) })}`;

  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('remind.title')} image="/models/atelier-boutique.webp" lead={t('remind.lead')} />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <nav className="flex flex-wrap gap-1 rounded-full border border-line bg-white p-1" aria-label={t('remind.title')}>
          {TABS.map((k) => <Link key={k} href={link({ tab: k })} aria-current={tab === k ? 'page' : undefined} className={`rounded-full px-4 py-1.5 text-sm transition ${tab === k ? 'bg-ink text-ivory' : 'hover:text-gold-dark'}`}>{t(`remind.${k}`)}</Link>)}
        </nav>
        <nav className="flex flex-wrap items-center gap-2" aria-label={t('work.atelier')}>
          {[['all', t('work.allAteliers')] as const, ...ATELIERS.map((a) => [a, t(`work.${a}`)] as const)].map(([k, label]) => {
            const on = k === 'all' ? !at : at === k;
            return <Link key={k} href={link({ at: k })} className={`rounded-full border px-3.5 py-1.5 text-sm transition ${on ? 'bg-ink text-ivory border-ink' : 'bg-white border-line hover:border-gold'}`}>{label}</Link>;
          })}
        </nav>
      </div>

      {tab === 'campaign' ? (
        <div className="grid xl:grid-cols-[300px_minmax(0,1fr)] gap-6 items-start">
          <form className="card p-5 space-y-4" method="get">
            <input type="hidden" name="tab" value="campaign" /><input type="hidden" name="at" value={f.at || 'all'} />
            <p className="text-sm text-stone">{t('remind.campaignLead')}</p>
            <div><label className="label" htmlFor="c-svc">{t('work.service')}</label>
              <select id="c-svc" name="svc" defaultValue={f.svc} className="field"><option value="">{t('work.allServices')}</option>{SERVICES.map((s) => <option key={s} value={s}>{t(`work.${s}`)}</option>)}</select></div>
            <div><label className="label" htmlFor="c-tier">{t('remind.tier')}</label>
              <select id="c-tier" name="tier" defaultValue={f.tier} className="field"><option value="">{t('remind.allTiers')}</option>{LOYALTY_TIERS.map((s) => <option key={s} value={s}>{t(`loyal.${s}`)}</option>)}</select></div>
            <div><label className="label" htmlFor="c-m">{t('remind.inactive')}</label>
              <select id="c-m" name="months" defaultValue={String(f.months)} className="field">{CAMPAIGN_MONTHS.map((m) => <option key={m} value={m}>{m ? t('remind.months', { n: m }) : t('remind.anyTime')}</option>)}</select></div>
            <button className="btn btn-primary btn-sm w-full">{t('remind.show')}</button>
            {can(v, 'customers.view') && <a href={exportHref} className="btn btn-ghost btn-sm w-full">{t('remind.export')}</a>}
          </form>
          <CampaignList locale={locale} rows={campaign.map((r) => ({ id: r.id, name: r.name, wa: waNumber(r.phone), meta: isAtelier(r.atelier) ? t(`work.${r.atelier}`) : '', orders: r.orders, spent: r.spent, last: r.last, tier: r.tier, sent: sentLabel('campaign', r.id) }))} />
        </div>
      ) : (
        <div className="space-y-8">
          {reviewMissing && <p className="rounded-lg border border-gold/40 bg-[#F3EEE6] px-4 py-3 text-sm">{t('remind.noReviewLink')} {can(v, 'settings.manage') && <Link className="link-u ms-1" href={`/${locale}/admin/settings#reviews`}>{t('admin.settings')}</Link>}</p>}
          {!canOrders && tab !== 'birthdays' && <p className="text-stone text-sm">{t('remind.none')}</p>}
          {sections.map((s) => (
            <section key={s.title}>
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <div><h2 className="font-serif text-2xl">{s.title} <span className="num text-base text-stone">({s.lines.length})</span></h2><p className="text-sm text-stone">{s.lead}</p></div>
              </div>
              {s.lines.length === 0 ? <p className="card px-5 py-4 text-sm text-stone">{t('remind.none')}</p> : (
                <ul className="card divide-y divide-line">
                  {s.lines.map((l) => (
                    <li key={l.key} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                      <div className="min-w-0">
                        <Link href={l.href} className="font-medium link-u">{l.name}</Link>
                        <p className="text-xs text-stone mt-0.5" dir="auto">{l.meta}</p>
                      </div>
                      {l.noLink ? <span className="text-xs text-stone">{t('reviewSet.title')} : —</span> : l.wa ? <WaSend locale={locale} href={`https://wa.me/${l.wa}?text=${encodeURIComponent(l.msg)}`} customerId={l.customerId} orderId={l.orderId} kind={l.kind} sentLabel={l.sent} />
                        : <span className="text-xs text-stone">{t('remind.noPhone')}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
