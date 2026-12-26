import Link from 'next/link';
import { formatDate, formatForeign, formatMoney, lt, type LText, type TKey } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { FilterForm } from '@/components/lux-ui';

type Log = { id: number; actor_id: string | null; action: 'INSERT' | 'UPDATE' | 'DELETE'; table_name: string; record_id: string | null; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; created_at: string };
const TABLES = ['orders', 'order_items', 'payments', 'expenses', 'cash_closings', 'stock_movements', 'supplies', 'fabrics', 'products', 'tailor_payouts', 'tailor_advances', 'tailor_rates', 'production_tasks', 'order_transfers', 'order_qc', 'photos', 'profiles', 'role_permissions', 'settings', 'order_measurement_snapshots', 'customization_options', 'customization_values', 'order_statuses'] as const;
const SKIP = new Set(['updated_at', 'created_at', 'search', 'receipt_token']);
const PAGE = 100;

/** Activity log: every audited change, newest first, filtered by item, person and dates. */
export default async function Journal({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tb?: string; who?: string; from?: string; to?: string; before?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  await requirePermission(locale, 'employees.manage');
  const sb = (await supabaseServer())!;
  const tb = (TABLES as readonly string[]).includes(sp.tb ?? '') ? sp.tb! : '';
  const who = /^[0-9a-f-]{36}$/i.test(sp.who ?? '') ? sp.who! : '';
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const from = day.test(sp.from ?? '') ? sp.from! : '', to = day.test(sp.to ?? '') ? sp.to! : '';
  const before = /^\d+$/.test(sp.before ?? '') ? Number(sp.before) : 0;
  let q = sb.from('audit_logs').select('id,actor_id,action,table_name,record_id,old_data,new_data,created_at').order('id', { ascending: false }).limit(PAGE);
  if (tb) q = q.eq('table_name', tb);
  if (who) q = q.eq('actor_id', who);
  if (from) q = q.gte('created_at', `${from}T00:00:00+01:00`);
  if (to) q = q.lte('created_at', `${to}T23:59:59+01:00`);
  if (before) q = q.lt('id', before);
  const [{ data }, { data: team }] = await Promise.all([q, sb.from('profiles').select('id,full_name,role').neq('role', 'customer').order('full_name')]);
  const logs = (data ?? []) as Log[];
  const ids = [...new Set(logs.map((l) => l.actor_id).filter((x): x is string => !!x))];
  const { data: names } = ids.length ? await sb.rpc('audit_actor_names', { p_ids: ids }) : { data: [] };
  const nameOf = new Map(((names ?? []) as { id: string; full_name: string | null }[]).map((n) => [n.id, n.full_name ?? '—']));
  const money = (x: unknown) => (x == null || x === '' ? '' : formatMoney(Number(x), locale));
  const str = (x: unknown) => (x == null ? '' : typeof x === 'object' ? lt(x as LText, locale) || '' : String(x));
  // a readable name for the changed item
  const label = (l: Log) => {
    const d = (l.new_data ?? l.old_data ?? {}) as Record<string, unknown>;
    switch (l.table_name) {
      case 'orders': return str(d.order_number);
      case 'order_items': return str(d.product_snapshot && (d.product_snapshot as { name?: LText }).name);
      case 'payments': return [money(d.amount), d.received_currency ? formatForeign(Number(d.received_amount), String(d.received_currency)) : '', str(d.method)].filter(Boolean).join(' · ');
      case 'expenses': return [str(d.label), money(d.amount)].filter(Boolean).join(' · ');
      case 'fabrics': return str(d.sku);
      case 'products': case 'customization_options': case 'customization_values': case 'order_statuses': return str(d.name);
      case 'supplies': return str(d.name);
      case 'stock_movements': return `${Number(d.qty) > 0 ? '+' : ''}${str(d.qty)} · ${str(d.kind)}`;
      case 'role_permissions': return `${str(d.role)} · ${str(d.permission)}`;
      case 'profiles': return str(d.full_name) || str(d.email);
      case 'settings': return str(d.key);
      case 'cash_closings': return [str(d.atelier), str(d.day)].filter(Boolean).join(' · ');
      case 'tailor_payouts': case 'tailor_advances': return money(d.net ?? d.amount);
      case 'tailor_rates': return str(d.piece);
      case 'order_transfers': return `${str(d.from_atelier)} → ${str(d.to_atelier)}`;
      case 'production_tasks': return str(d.status);
      case 'photos': return str(d.kind);
      case 'order_qc': return d.passed ? '✓' : '…';
      default: return l.record_id?.slice(0, 8) ?? '';
    }
  };
  const orderLink = (l: Log) => {
    const d = (l.new_data ?? l.old_data ?? {}) as Record<string, unknown>;
    const id = l.table_name === 'orders' ? d.id : d.order_id;
    return typeof id === 'string' && l.action !== 'DELETE' ? `/${locale}/admin/orders/${id}` : null;
  };
  const changed = (l: Log) => (l.action !== 'UPDATE' || !l.old_data || !l.new_data ? [] : Object.keys(l.new_data).filter((k) => !SKIP.has(k) && JSON.stringify(l.old_data![k]) !== JSON.stringify(l.new_data![k])));
  const short = (x: unknown) => { const s = typeof x === 'object' && x !== null ? (lt(x as LText, locale) || JSON.stringify(x)) : String(x ?? '—'); return s.length > 80 ? `${s.slice(0, 77)}…` : s; };
  const keep = { ...(tb ? { tb } : {}), ...(who ? { who } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const tone = { INSERT: 'text-ok', UPDATE: 'text-gold-dark', DELETE: 'text-danger' } as const;
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('journal.title')} image="/models/atelier-tape.webp" lead={t('journal.lead')} />
      <FilterForm className="card !shadow-none p-4 sm:p-5 mb-5 grid gap-3 grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] items-end">
        <div><label className="label" htmlFor="j-tb">{t('journal.what')}</label>
          <select id="j-tb" name="tb" defaultValue={tb} className="field !min-h-11"><option value="">{t('journal.allTables')}</option>{TABLES.map((x) => <option key={x} value={x}>{t(`journal.t_${x}` as TKey)}</option>)}</select></div>
        <div><label className="label" htmlFor="j-who">{t('journal.who')}</label>
          <select id="j-who" name="who" defaultValue={who} className="field !min-h-11"><option value="">{t('journal.allPeople')}</option>{(team ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name ?? p.id.slice(0, 8)}</option>)}</select></div>
        <div><label className="label" htmlFor="j-from">{t('journal.from')}</label><input id="j-from" type="date" name="from" defaultValue={from} className="field !min-h-11" /></div>
        <div><label className="label" htmlFor="j-to">{t('journal.to')}</label><input id="j-to" type="date" name="to" defaultValue={to} className="field !min-h-11" /></div>
        <div className="col-span-2 lg:col-span-1 flex gap-2"><button className="btn btn-primary btn-sm !min-h-11 flex-1 lg:flex-none lg:px-8">{t('common.filter')}</button>
          {Object.keys(keep).length > 0 && <Link href="?" className="btn btn-ghost btn-sm !min-h-11 flex-1 lg:flex-none">{t('common.reset')}</Link>}</div>
      </FilterForm>
      {logs.length === 0 ? <div className="empty-state"><p className="font-serif text-2xl">{t('journal.none')}</p></div> : (
        <div className="card"><table className="table table-fixed">
          <thead><tr><th className="w-[8.5rem]">{t('journal.when')}</th><th className="w-[10rem]">{t('journal.who')}</th><th className="w-[8rem]">{t('journal.action')}</th><th>{t('journal.what')}</th></tr></thead>
          <tbody>{logs.map((l) => { const f = changed(l); const link = orderLink(l); return (
            <tr key={l.id}>
              <td data-label={t('journal.when')} className="whitespace-nowrap text-xs">{formatDate(l.created_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' })}</td>
              <td data-label={t('journal.who')} className="truncate">{l.actor_id ? nameOf.get(l.actor_id) ?? '—' : <span className="text-stone">{t('journal.system')}</span>}</td>
              <td data-label={t('journal.action')} className={`text-sm font-medium ${tone[l.action]}`}>{t(`journal.a_${l.action}`)}</td>
              <td data-label={t('journal.what')} className="min-w-0">
                <span className="text-stone text-xs block">{t(`journal.t_${l.table_name}` as TKey) || l.table_name}</span>
                {link ? <Link href={link} className="link-u break-words">{label(l) || '—'}</Link> : <span className="break-words">{label(l) || '—'}</span>}
                {f.length > 0 && <details className="mt-1"><summary className="cursor-pointer text-xs text-gold-dark">{t('journal.fields', { n: f.length })}</summary>
                  <ul className="mt-1 space-y-0.5 text-xs">{f.slice(0, 12).map((k) => <li key={k} className="break-words"><span className="text-stone">{k}</span> : <s className="text-stone">{short(l.old_data![k])}</s> → {short(l.new_data![k])}</li>)}</ul></details>}
              </td>
            </tr>); })}</tbody>
        </table></div>
      )}
      <nav className="flex justify-between mt-6 text-sm">
        {before ? <Link className="btn btn-ghost btn-sm" href={`?${new URLSearchParams(keep)}`}>{t('journal.newest')}</Link> : <span />}
        {logs.length === PAGE && <Link className="btn btn-ghost btn-sm" href={`?${new URLSearchParams({ ...keep, before: String(logs[logs.length - 1].id) })}`}>{t('journal.older')} →</Link>}
      </nav>
    </div>
  );
}
