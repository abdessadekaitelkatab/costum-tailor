import Link from 'next/link';
import { ATELIERS, EXPENSE_CATEGORIES, addDays, formatDate, formatForeign, formatMoney, isAtelier, shopDay, shopDayStartIso, type TKey } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { Icon } from '@/components/lux-icons';
import { ExpenseForm } from '@/components/expense-form';
import { CloseCashForm } from '@/components/close-cash-form';
import { ConfirmButton } from '@/components/forms';
import { deleteExpense } from '@/lib/actions/cash';
import { ChipNav } from '@/components/chip-nav';
import { NavForm } from '@/components/lux-ui';
import { Received } from '@/components/pay-amount';

type Pay = { id: string; kind: string; method: string; amount: number; received_currency?: string | null; received_amount?: number | null; fx_rate?: number | null; created_at: string; order: { id: string; order_number: string; customer: { full_name: string | null } | null } | null; by: { full_name: string | null } | null };
type Exp = { id: string; category: string; label: string; amount: number; method: string; spent_on: string; note: string | null; receipt_path: string | null; by: { full_name: string | null } | null };
type Closing = { id: string; day: string; expected_cash: number; counted_cash: number; difference: number; note: string | null; closed_at: string; by: { full_name: string | null } | null };
type Summary = { in: Record<string, number>; in_total: number; refunds: number; payments: number; out: Record<string, number>; out_total: number; expected_cash: number; /** euro and dollar notes of the day, in their own currency */ foreign_cash?: Record<string, number> };
type Finance = { income: number; expenses: number; profit: number; by_category: Record<string, number> };
const BUCKET: Record<string, TKey> = { cash: 'caisse.cash', card_terminal: 'caisse.card', bank_transfer: 'caisse.transfer', cheque: 'caisse.cheque', other: 'caisse.other' };
const PAY_BUCKET = (m: string) => (['cash', 'in_store', 'cash_on_delivery'].includes(m) ? 'cash' : ['card_terminal', 'bank_transfer', 'cheque'].includes(m) ? m : 'other');
const KIND: Record<string, TKey> = { deposit: 'admin.deposit', balance: 'admin.balancePay', full: 'admin.full', refund: 'admin.refund' };

/** Cash desk: one workshop's day (payments, expenses, closing) or a month's result. */
export default async function Cash({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ at?: string; day?: string; v?: string; m?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requirePermission(locale, 'payments.view');
  const sb = (await supabaseServer())!;
  const manage = can(v, 'payments.manage');
  const today = shopDay();
  const monthView = sp.v === 'month';
  const { data: me } = await sb.from('profiles').select('atelier').eq('id', v.id).maybeSingle();
  const mine = (me as { atelier?: string | null } | null)?.atelier;
  const at = isAtelier(sp.at) ? sp.at : sp.at === 'all' && monthView ? '' : isAtelier(mine) ? mine : 'casablanca';
  const money = (n: number) => formatMoney(Number(n) || 0, locale);
  const hm = (x: string) => formatDate(x, locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });
  const href = (o: Record<string, string>) => `?${new URLSearchParams(o)}`;
  const tabs = (
    <nav className="flex flex-wrap items-center justify-between gap-3 mb-5">
      <ChipNav variant="seg" className="flex items-center gap-1 rounded-full border border-line bg-white p-1 text-sm" items={[['day', t('caisse.day')], ['month', t('caisse.month')]].map(([k, label]) => ({ key: k,
        href: href({ ...(k === 'month' ? { v: k } : {}), ...(at ? { at } : {}) }), label, on: (k === 'month') === monthView }))} />
      <ChipNav label={t('work.atelier')} items={[...(monthView ? [['all', t('work.allAteliers')] as const] : []), ...ATELIERS.map((a) => [a, t(`work.${a}`)] as const)].map(([k, label]) => ({ key: k,
        href: href({ ...(monthView ? { v: 'month', ...(sp.m ? { m: sp.m } : {}) } : sp.day ? { day: sp.day } : {}), at: k }), label, on: k === 'all' ? !at : at === k }))} />
    </nav>
  );

  if (monthView) {
    const m = /^\d{4}-\d{2}$/.test(sp.m ?? '') ? sp.m! : today.slice(0, 7);
    const from = `${m}-01`, next = addDays(addDays(from, 31).slice(0, 7) + '-01', 0), to = addDays(next, -1);
    const prevM = addDays(from, -1).slice(0, 7), nextM = next.slice(0, 7);
    let eq = sb.from('expenses').select('id,category,label,amount,method,spent_on,note,receipt_path,by:profiles!expenses_created_by_fkey(full_name)').gte('spent_on', from).lte('spent_on', to).order('spent_on', { ascending: false }).limit(500);
    if (at) eq = eq.eq('atelier', at);
    const [{ data: fin }, { data: ex }] = await Promise.all([sb.rpc('finance_summary', { p_from: from, p_to: to, p_atelier: at || null }), eq]);
    const f = (fin ?? { income: 0, expenses: 0, profit: 0, by_category: {} }) as Finance;
    const cats = EXPENSE_CATEGORIES.map((c) => ({ c, n: Number(f.by_category[c] ?? 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
    const max = Math.max(1, ...cats.map((x) => x.n));
    return (
      <div>
        <AdminHeader eyebrow={t('admin.title')} title={t('caisse.title')} image="/models/atelier-tailor.webp" lead={t('caisse.lead')}>
          <a className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href={`/api/admin/export?${new URLSearchParams({ kind: 'expenses', locale, from, to, ...(at ? { at } : {}) })}`}>{t('caisse.export')}</a>
        </AdminHeader>
        {tabs}
        <div className="flex items-center gap-2 mb-5">
          <Link href={href({ v: 'month', m: prevM, at: at || 'all' })} className="icon-btn border border-line bg-white" aria-label="←"><Icon name="arrow" size={16} className="rotate-180 rtl:rotate-0" /></Link>
          <p className="font-serif text-2xl px-1 capitalize">{formatDate(from, locale, { month: 'long', year: 'numeric' })}</p>
          <Link href={href({ v: 'month', m: nextM, at: at || 'all' })} className="icon-btn border border-line bg-white" aria-label="→"><Icon name="arrow" size={16} className="rtl:rotate-180" /></Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-3 mb-6">
          <div className="card p-5"><p className="text-sm text-stone">{t('caisse.income')}</p><p className="num font-light text-3xl mt-1">{money(f.income)}</p></div>
          <div className="card p-5"><p className="text-sm text-stone">{t('caisse.outTotal')}</p><p className="num font-light text-3xl mt-1">{money(f.expenses)}</p></div>
          <div className={`card p-5 ${f.profit < 0 ? '!border-danger/50' : ''}`}><p className="text-sm text-stone">{t('caisse.profit')}</p><p className={`num font-light text-3xl mt-1 ${f.profit < 0 ? 'text-danger' : 'text-ok'}`}>{money(f.profit)}</p><p className="text-xs text-stone mt-1">{t('caisse.resultHint')}</p></div>
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <section className="card p-6"><h2 className="font-serif text-2xl mb-4">{t('caisse.byCategory')}</h2>
            {cats.length === 0 ? <p className="text-sm text-stone">{t('caisse.noExpenses')}</p> : <ul className="space-y-3">{cats.map(({ c, n }) => (
              <li key={c}><div className="flex justify-between text-sm"><span>{t(`caisse.cat_${c}`)}</span><span className="num">{money(n)}</span></div>
                <div className="h-1.5 rounded-full bg-[#EFE8DC] mt-1"><div className="h-full rounded-full bg-gold" style={{ width: `${(n / max) * 100}%` }} /></div></li>))}</ul>}
          </section>
          <ExpenseTable rows={(ex ?? []) as unknown as Exp[]} />
        </div>
      </div>
    );
  }

  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? '') && sp.day! <= today ? sp.day! : today;
  const fromIso = shopDayStartIso(day), toIso = shopDayStartIso(addDays(day, 1));
  const [{ data: sum }, { data: pays }, { data: ex }, { data: closing }, { data: hist }] = await Promise.all([
    sb.rpc('cash_summary', { p_atelier: at, p_day: day }),
    sb.from('payments').select('*,order:orders!inner(id,order_number,atelier,customer:profiles!orders_customer_id_fkey(full_name)),by:profiles!payments_recorded_by_fkey(full_name)')
      .eq('order.atelier', at).eq('status', 'succeeded').gte('created_at', fromIso).lt('created_at', toIso).order('created_at').limit(500),
    sb.from('expenses').select('id,category,label,amount,method,spent_on,note,receipt_path,by:profiles!expenses_created_by_fkey(full_name)').eq('atelier', at).eq('spent_on', day).order('created_at'),
    sb.from('cash_closings').select('id,day,expected_cash,counted_cash,difference,note,closed_at,by:profiles!cash_closings_closed_by_fkey(full_name)').eq('atelier', at).eq('day', day).maybeSingle(),
    sb.from('cash_closings').select('id,day,expected_cash,counted_cash,difference,note,closed_at,by:profiles!cash_closings_closed_by_fkey(full_name)').eq('atelier', at).order('day', { ascending: false }).limit(8),
  ]);
  const s = (sum ?? { in: {}, in_total: 0, refunds: 0, payments: 0, out: {}, out_total: 0, expected_cash: 0 }) as Summary;
  const foreign = Object.entries(s.foreign_cash ?? {}).map(([cur, n]) => formatForeign(n, cur)).join(' · ');
  const c = closing as unknown as Closing | null;
  const tiles: [TKey, number][] = [['caisse.cash', s.in.cash ?? 0], ['caisse.card', s.in.card_terminal ?? 0], ['caisse.transfer', s.in.bank_transfer ?? 0], ['caisse.cheque', s.in.cheque ?? 0]];
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('caisse.title')} image="/models/atelier-tailor.webp" lead={t('caisse.lead')} />
      {tabs}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <Link href={href({ day: addDays(day, -1), at })} className="icon-btn border border-line bg-white" aria-label={t('caisse.prevDay')}><Icon name="arrow" size={16} className="rotate-180 rtl:rotate-0" /></Link>
        <p className="font-serif text-2xl px-1 capitalize">{formatDate(day, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        {day < today && <Link href={href({ day: addDays(day, 1), at })} className="icon-btn border border-line bg-white" aria-label={t('caisse.nextDay')}><Icon name="arrow" size={16} className="rtl:rotate-180" /></Link>}
        {day !== today && <Link href={href({ at })} className="btn btn-ghost btn-sm">{t('caisse.today')}</Link>}
        <NavForm className="ms-auto flex items-center gap-2"><input type="hidden" name="at" value={at} /><input type="date" name="day" max={today} defaultValue={day} className="field !min-h-10 !w-auto" aria-label={t('caisse.date')} /><button className="btn btn-ghost btn-sm">OK</button></NavForm>
      </div>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-3">
        {tiles.map(([k, n]) => <div key={k} className="card p-4 sm:p-5"><p className="text-sm text-stone">{t(k)}</p><p className="num font-light text-2xl sm:text-3xl mt-1">{money(n)}</p></div>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3 mb-6">
        <div className="card p-4 sm:p-5"><p className="text-sm text-stone">{t('caisse.inTotal')}</p><p className="num text-2xl mt-1">{money(s.in_total)}</p>{Number(s.refunds) > 0 && <p className="text-xs text-stone mt-1">{t('caisse.refunds')} : {money(s.refunds)}</p>}</div>
        <div className="card p-4 sm:p-5"><p className="text-sm text-stone">{t('caisse.outTotal')}</p><p className="num text-2xl mt-1">{money(s.out_total)}</p></div>
        <div className="card p-4 sm:p-5 !border-gold"><p className="text-sm text-stone">{t('caisse.expected')}</p><p className="num text-2xl mt-1 text-gold-dark">{money(s.expected_cash)}</p>{foreign && <p className="text-sm mt-1">{t('fx.apart', { list: foreign })}</p>}<p className="text-xs text-stone mt-1">{t('caisse.expectedHint')}</p></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6 min-w-0">
          <section className="card p-0 overflow-hidden"><h2 className="font-serif text-2xl px-6 pt-5 pb-3">{t('caisse.payments')}</h2>
            {(pays ?? []).length === 0 ? <p className="px-6 pb-6 text-sm text-stone">{t('caisse.noPayments')}</p> : (
              <table className="table table-fixed"><thead><tr><th className="w-[4.5rem]">{t('caisse.time')}</th><th>{t('admin.customer')}</th><th className="hidden sm:table-cell w-[8rem]">{t('caisse.kind')}</th><th className="w-[8rem]">{t('caisse.method')}</th><th className="w-[8rem] !text-end">{t('caisse.amount')}</th></tr></thead>
                <tbody>{((pays ?? []) as unknown as Pay[]).map((p) => (
                  <tr key={p.id}><td data-label={t('caisse.time')} className="num">{hm(p.created_at)}</td>
                    <td data-label={t('admin.customer')} className="min-w-0"><span className="block truncate">{p.order?.customer?.full_name ?? '—'}</span>{p.order && <Link href={`/${locale}/admin/orders/${p.order.id}`} className="text-xs link-u text-stone" dir="ltr">{p.order.order_number}</Link>}</td>
                    <td data-label={t('caisse.kind')} className="hidden sm:table-cell">{KIND[p.kind] ? t(KIND[p.kind]!) : p.kind}</td>
                    <td data-label={t('caisse.method')}>{t(BUCKET[PAY_BUCKET(p.method)]!)}</td>
                    <td data-label={t('caisse.amount')} className={`num ${p.kind === 'refund' ? 'text-danger' : ''}`}><span className="block min-w-0">{p.kind === 'refund' ? '−' : ''}{money(p.amount)}<Received p={p} /></span></td></tr>
                ))}</tbody></table>)}
          </section>
          <ExpenseTable rows={(ex ?? []) as unknown as Exp[]} />
        </div>
        <div className="space-y-6 min-w-0">
          <section className="card p-6"><h2 className="font-serif text-2xl mb-1">{t('caisse.closing')}</h2>
            {c && <div className="text-sm mt-3 mb-4 space-y-1">
              <p className="flex justify-between"><span className="text-stone">{t('caisse.expected')}</span><span className="num">{money(c.expected_cash)}</span></p>
              <p className="flex justify-between"><span className="text-stone">{t('caisse.counted')}</span><span className="num">{money(c.counted_cash)}</span></p>
              <p className={`flex justify-between font-medium ${Number(c.difference) === 0 ? 'text-ok' : 'text-danger'}`}><span>{Number(c.difference) === 0 ? t('caisse.exact') : t('caisse.difference')}</span><span className="num">{Number(c.difference) > 0 ? '+' : ''}{money(c.difference)}</span></p>
              <p className="text-xs text-stone pt-1">{t('caisse.closedBy', { name: c.by?.full_name ?? '—', time: formatDate(c.closed_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }) })}{c.note ? ` · ${c.note}` : ''}</p>
            </div>}
            {foreign && <p className="text-sm mt-2">{t('fx.apart', { list: foreign })}</p>}
            {manage && <CloseCashForm locale={locale} atelier={at} day={day} again={!!c} />}
          </section>
          {manage && <section className="card p-6"><h2 className="font-serif text-2xl mb-4">{t('caisse.addExpense')}</h2><ExpenseForm locale={locale} atelier={at} day={day} /></section>}
          <section className="card p-6"><h2 className="font-serif text-2xl mb-3">{t('caisse.history')}</h2>
            {(hist ?? []).length === 0 ? <p className="text-sm text-stone">{t('caisse.noClosings')}</p> : <ul className="divide-y divide-line text-sm">{((hist ?? []) as unknown as Closing[]).map((h) => (
              <li key={h.id} className="py-2 flex items-center justify-between gap-3"><Link href={href({ day: h.day, at })} className="link-u">{formatDate(h.day, locale, { weekday: 'short', day: 'numeric', month: 'short' })}</Link>
                <span className="num">{money(h.counted_cash)}</span><span className={`num text-xs ${Number(h.difference) === 0 ? 'text-ok' : 'text-danger'}`}>{Number(h.difference) > 0 ? '+' : ''}{money(h.difference)}</span></li>))}</ul>}
          </section>
        </div>
      </div>
    </div>
  );

  async function ExpenseTable({ rows }: { rows: Exp[] }) {
    const paths = rows.map((r) => r.receipt_path).filter((x): x is string => !!x);
    const { data: urls } = paths.length ? await sb.storage.from('private').createSignedUrls(paths, 3600) : { data: [] };
    const url = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
    return (
      <section className="card p-0 overflow-hidden"><h2 className="font-serif text-2xl px-6 pt-5 pb-3">{t('caisse.expenses')}</h2>
        {rows.length === 0 ? <p className="px-6 pb-6 text-sm text-stone">{t('caisse.noExpenses')}</p> : (
          <table className="table table-fixed"><thead><tr>{monthView && <th className="w-[6rem]">{t('caisse.date')}</th>}<th>{t('caisse.label')}</th><th className="hidden sm:table-cell w-[9rem]">{t('caisse.method')}</th><th className="w-[8rem] !text-end">{t('caisse.amount')}</th>{manage && <th className="w-[5.5rem]"><span className="sr-only">{t('caisse.remove')}</span></th>}</tr></thead>
            <tbody>{rows.map((e) => (
              <tr key={e.id}>{monthView && <td data-label={t('caisse.date')} className="num">{formatDate(e.spent_on, locale, { day: 'numeric', month: 'short' })}</td>}
                <td data-label={t('caisse.label')} className="min-w-0"><span className="block truncate">{e.label}</span><span className="block text-xs text-stone truncate">{t(`caisse.cat_${e.category}` as TKey)}{e.by?.full_name ? ` · ${e.by.full_name}` : ''}{e.note ? ` · ${e.note}` : ''}</span>
                  {e.receipt_path && url.get(e.receipt_path) && <a href={url.get(e.receipt_path)!} target="_blank" rel="noopener noreferrer" className="text-xs link-u text-gold-dark">{t('caisse.receiptView')}</a>}</td>
                <td data-label={t('caisse.method')} className="hidden sm:table-cell">{t(BUCKET[e.method] ?? 'caisse.other')}</td>
                <td data-label={t('caisse.amount')} className="num">{money(e.amount)}</td>
                {manage && <td data-label=" "><form action={deleteExpense}><input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={e.id} /><ConfirmButton label={t('caisse.remove')} confirm={t('caisse.removeConfirm')} className="text-xs text-danger underline" /></form></td>}</tr>
            ))}</tbody></table>)}
      </section>
    );
  }
}
