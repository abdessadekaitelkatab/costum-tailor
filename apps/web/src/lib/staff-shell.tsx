import { daysBetween, formatDate, lt, makeT, shopDay, type Locale, type LText } from '@ct/shared';
import { withDueView } from './deadlines';
import type { Viewer } from './auth';
import { can } from './auth';
import { supabaseServer } from './supabase/server';
import { signOutAction } from './actions/auth';
import { StaffShell, type ShellNavItem } from '@/components/staff-shell';
import { TableLabels } from '@/components/table-labels';

/** Server wrapper: loads the profile chip and the alerts (new orders + fittings in the next 48 h), then renders the shell. */
export async function StaffFrame({ locale, v, nav, section, area, children }: { locale: Locale; v: Viewer; nav: ShellNavItem[]; section: string; area: 'admin' | 'workshop'; children: React.ReactNode }) {
  const t = makeT(locale);
  const sb = await supabaseServer();
  const soon = new Date(Date.now() + 2 * 864e5).toISOString();
  const now = new Date().toISOString();
  const today = shopDay();
  const [{ data: role }, { data: fresh }, { data: fittings }, { data: late }] = await Promise.all([
    sb ? sb.from('roles').select('name').eq('code', v.role).maybeSingle() : Promise.resolve({ data: null }),
    sb && can(v, 'orders.view_all') ? sb.from('orders').select('id,order_number,created_at,customer:profiles!orders_customer_id_fkey(full_name)').eq('status', 'received').order('created_at', { ascending: false }).limit(6) : Promise.resolve({ data: [] }),
    sb && can(v, 'orders.view_all') ? sb.from('orders').select('id,order_number,fitting_at,customer:profiles!orders_customer_id_fkey(full_name)').gte('fitting_at', now).lte('fitting_at', soon).order('fitting_at').limit(6) : Promise.resolve({ data: [] }),
    sb && can(v, 'orders.view_all') ? withDueView(sb.from('orders').select('id,order_number,estimated_completion,customer:profiles!orders_customer_id_fkey(full_name)'), 'late', today).order('estimated_completion').limit(5) : Promise.resolve({ data: [] }),
  ]);
  type A = { id: string; order_number: string; created_at?: string; fitting_at?: string; estimated_completion?: string; customer: { full_name: string | null } | null };
  const base = area === 'admin' ? `/${locale}/admin/orders` : `/${locale}/workshop/orders`;
  const dt = (x: string) => formatDate(x, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });
  const alerts = [
    ...((late ?? []) as unknown as A[]).map((o) => ({ href: `${base}/${o.id}`, title: `${t('due.shellLate')} · ${o.customer?.full_name ?? o.order_number}`, meta: `${o.order_number} · ${t('due.lateBy', { n: daysBetween(o.estimated_completion!, today) })}`, tone: 'danger' as const })),
    ...((fittings ?? []) as unknown as A[]).map((o) => ({ href: `${base}/${o.id}`, title: `${t('shell.fitting')} · ${o.customer?.full_name ?? o.order_number}`, meta: `${o.order_number} · ${dt(o.fitting_at!)}` })),
    ...((fresh ?? []) as unknown as A[]).map((o) => ({ href: `${base}/${o.id}#f`, title: `${t('shell.newOrder')} · ${o.customer?.full_name ?? '—'}`, meta: `${o.order_number} · ${dt(o.created_at!)}` })),
  ];
  const name = v.full_name || v.email || 'COSTUM TAILOR';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || 'CT';
  return (
    <StaffShell locale={locale} nav={nav} alerts={alerts} alertsHref={area === 'admin' ? `/${locale}/admin/orders?${(late ?? []).length ? 'd=late' : 'status=received'}` : `/${locale}/workshop`}
      user={{ name, role: lt(role?.name as LText, locale) || v.role, initials }} signOut={signOutAction} searchAction={`/${locale}/admin/search`}
      labels={{ search: t('common.search'), searchPh: t('shell.searchPh'), alerts: t('shell.alerts'), noAlerts: t('shell.noAlerts'), seeAll: t('shell.seeAll'), signOut: t('nav.signOut'), menu: t('nav.menu'), close: t('nav.close'), site: 'Site', account: t('nav.account'), tagline1: t('shell.tagline1'), tagline2: t('shell.tagline2'), section }}>
      <TableLabels />
      {children}
    </StaffShell>
  );
}
