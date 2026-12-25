import { redirect } from 'next/navigation';
import { DONE_STATUSES, addDays, daysBetween, formatDate, lt, makeT, shopDay, type Locale, type LText } from '@ct/shared';
import { withDueView } from './deadlines';
import type { Viewer } from './auth';
import { can } from './auth';
import { supabaseServer } from './supabase/server';
import { signOutAction } from './actions/auth';
import { StaffShell, type ShellNavItem } from '@/components/staff-shell';
import { TableLabels } from '@/components/table-labels';
import { OfflineAgent } from '@/components/offline-agent';
import { ReminderAgent } from '@/components/reminder-agent';

/** Server wrapper: loads the profile chip and the alerts (new orders, fittings in the next 48 h, deadlines of today and tomorrow), then renders the shell. */
export async function StaffFrame({ locale, v, nav, section, area, children }: { locale: Locale; v: Viewer; nav: ShellNavItem[]; section: string; area: 'admin' | 'workshop'; children: React.ReactNode }) {
  const t = makeT(locale);
  const sb = await supabaseServer();
  const soon = new Date(Date.now() + 2 * 864e5).toISOString();
  const now = new Date().toISOString();
  const today = shopDay();
  // a team account still on its temporary password chooses its own first
  if (sb) { const { data: must } = await sb.rpc('must_change_password'); if (must === true) redirect(`/${locale}/first-password`); }
  const [{ data: role }, { data: fresh }, { data: fittings }, { data: late }, { data: dueSoon }, { data: invRows }, { data: supRows }, { data: road }] = await Promise.all([
    sb ? sb.from('roles').select('name').eq('code', v.role).maybeSingle() : Promise.resolve({ data: null }),
    sb && can(v, 'orders.view_all') ? sb.from('orders').select('id,order_number,created_at,customer:profiles!orders_customer_id_fkey(full_name)').eq('status', 'received').order('created_at', { ascending: false }).limit(6) : Promise.resolve({ data: [] }),
    sb && can(v, 'orders.view_all') ? sb.from('orders').select('id,order_number,fitting_at,customer:profiles!orders_customer_id_fkey(full_name)').gte('fitting_at', now).lte('fitting_at', soon).not('status', 'in', `(${DONE_STATUSES.join(',')})`).order('fitting_at').limit(6) : Promise.resolve({ data: [] }),
    sb && can(v, 'orders.view_all') ? withDueView(sb.from('orders').select('id,order_number,estimated_completion,customer:profiles!orders_customer_id_fkey(full_name)'), 'late', today).order('estimated_completion').limit(5) : Promise.resolve({ data: [] }),
    sb && can(v, 'orders.view_all') ? sb.from('orders').select('id,order_number,estimated_completion,customer:profiles!orders_customer_id_fkey(full_name)').gte('estimated_completion', today).lte('estimated_completion', addDays(today, 1)).not('status', 'in', `(${DONE_STATUSES.join(',')})`).order('estimated_completion').limit(6) : Promise.resolve({ data: [] }),
    // stock under its alert level (fabric metres, supplies) and garments on the road between the workshops
    sb && area === 'admin' && can(v, 'catalog.manage') ? sb.from('fabric_inventory').select('meters_in_stock,reorder_level').gt('reorder_level', 0).limit(2000) : Promise.resolve({ data: [] }),
    sb && area === 'admin' && can(v, 'catalog.manage') ? sb.from('supplies').select('quantity,reorder_level').eq('active', true).gt('reorder_level', 0).limit(2000) : Promise.resolve({ data: [] }),
    sb && can(v, 'orders.view_all') ? sb.from('order_transfers').select('order_id,to_atelier,sent_at,order:orders(order_number)').is('received_at', null).order('sent_at').limit(4) : Promise.resolve({ data: [] }),
  ]);
  const lowStock = [...((invRows ?? []) as { meters_in_stock: number; reorder_level: number }[]).filter((r) => Number(r.meters_in_stock) <= Number(r.reorder_level)),
    ...((supRows ?? []) as { quantity: number; reorder_level: number }[]).filter((r) => Number(r.quantity) <= Number(r.reorder_level))].length;
  type A = { id: string; order_number: string; created_at?: string; fitting_at?: string; estimated_completion?: string; customer: { full_name: string | null } | null };
  const base = area === 'admin' ? `/${locale}/admin/orders` : `/${locale}/workshop/orders`;
  const dt = (x: string) => formatDate(x, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });
  const alerts = [
    ...((late ?? []) as unknown as A[]).map((o) => ({ href: `${base}/${o.id}`, title: `${t('due.shellLate')} · ${o.customer?.full_name ?? o.order_number}`, meta: `${o.order_number} · ${t('due.lateBy', { n: daysBetween(o.estimated_completion!, today) })}`, tone: 'due' as const })),
    ...(lowStock ? [{ href: `/${locale}/admin/stock`, title: t('stock.lowCount', { n: lowStock }), meta: t('stock.title'), tone: 'danger' as const }] : []),
    ...((road ?? []) as unknown as { order_id: string; to_atelier: string; sent_at: string; order: { order_number: string } | null }[]).map((r) => ({ href: `${base}/${r.order_id}`, title: `${t('transfer.badge')} · ${r.order?.order_number ?? ''}`, meta: `${t('transfer.onRoad', { atelier: r.to_atelier === 'agadir' ? t('work.agadir') : t('work.casablanca') })} · ${dt(r.sent_at)}` })),
    ...((fittings ?? []) as unknown as A[]).map((o) => ({ href: `${base}/${o.id}`, title: `${t('shell.fitting')} · ${o.customer?.full_name ?? o.order_number}`, meta: `${o.order_number} · ${dt(o.fitting_at!)}`, tone: 'fitting' as const })),
    ...((dueSoon ?? []) as unknown as A[]).map((o) => ({ href: `${base}/${o.id}#d`, title: `${t(o.estimated_completion === today ? 'rappel.due_today' : 'rappel.due_tomorrow')} · ${o.customer?.full_name ?? o.order_number}`, meta: o.order_number, tone: 'due' as const })),
    ...((fresh ?? []) as unknown as A[]).map((o) => ({ href: `${base}/${o.id}#f`, title: `${t('shell.newOrder')} · ${o.customer?.full_name ?? '—'}`, meta: `${o.order_number} · ${dt(o.created_at!)}` })),
  ];
  const name = v.full_name || v.email || 'COSTUM TAILOR';
  const initials = name.split(/\s+/).map((w) => w.replace(/[^\p{L}]/gu, '')).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || 'CT';
  return (
    <StaffShell locale={locale} userId={v.id} nav={nav} alerts={alerts} alertsHref={area === 'admin' ? `/${locale}/admin/orders?${(late ?? []).length ? 'd=late' : 'status=received'}` : `/${locale}/workshop`}
      user={{ name, role: lt(role?.name as LText, locale) || v.role, initials }} signOut={signOutAction} searchAction={`/${locale}/admin/search`}
      labels={{ search: t('common.search'), searchPh: t('shell.searchPh'), alerts: t('shell.alerts'), noAlerts: t('shell.noAlerts'), seeAll: t('shell.seeAll'), signOut: t('nav.signOut'), menu: t('nav.menu'), close: t('nav.close'), site: 'Site', account: t('nav.account'), tagline1: t('shell.tagline1'), tagline2: t('shell.tagline2'), section }}>
      <TableLabels />
      <OfflineAgent locale={locale} />
      <ReminderAgent locale={locale} area={area} />
      {children}
    </StaffShell>
  );
}
