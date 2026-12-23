// Fittings and deadlines to remind the team of (yesterday's leftovers to tomorrow). The app asks every two minutes.
// Read as the signed-in staff member, so Row Level Security decides which orders are included.
import { DONE_STATUSES, LATE_DAYS, FITTING_GRACE_MIN, addDays, isAtelier, shopDay, shopDayStartIso, shopTime, type AgendaEvent } from '@ct/shared';
import { getViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store, private' } });

type Row = { id: string; order_number: string; atelier: string | null; fitting_at: string | null; due_at: string | null; estimated_completion: string | null; customer: { full_name: string | null } | null };
type Appt = { id: string; order_id: string | null; starts_at: string; atelier: string | null; customer: { full_name: string | null } | null };

const hm = (x: string) => { const { h, m } = shopTime(new Date(x)); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };

export async function GET(req: Request) {
  const v = await getViewer();
  if (!v) return json({ error: 'auth_required' }, 401);
  if (!v.isStaff) return json({ error: 'not_allowed' }, 403);
  const sb = (await supabaseServer())!;
  const area = new URL(req.url).searchParams.get('area') === 'workshop' ? 'workshop' : 'admin';

  const today = shopDay();
  const from = new Date(Date.now() - FITTING_GRACE_MIN * 60000).toISOString(), to = shopDayStartIso(addDays(today, 2));
  const { data: me } = await sb.from('profiles').select('atelier').eq('id', v.id).maybeSingle();
  const mine = (me as { atelier?: string | null } | null)?.atelier;
  // the staff member's home workshop, like the other lists; no home workshop = both
  const home = isAtelier(mine) ? `atelier.eq.${mine},atelier.is.null` : 'atelier.is.null,atelier.not.is.null';
  const closed = `(${DONE_STATUSES.join(',')})`;
  const cols = 'id,order_number,atelier,fitting_at,due_at,estimated_completion,customer:profiles!orders_customer_id_fkey(full_name)';
  const [fit, due, appts] = await Promise.all([
    sb.from('orders').select(cols).gte('fitting_at', from).lt('fitting_at', to).not('status', 'in', closed).or(home).order('fitting_at').limit(200),
    sb.from('orders').select(cols).gte('estimated_completion', addDays(today, -LATE_DAYS)).lte('estimated_completion', addDays(today, 1)).not('status', 'in', closed).or(home).order('estimated_completion').limit(200),
    // fittings booked by the client, not attached to an order (those of orders are read above)
    sb.from('appointments').select('id,order_id,starts_at,atelier,customer:profiles!appointments_customer_id_fkey(full_name)').eq('kind', 'fitting').is('order_id', null).in('status', ['booked', 'confirmed']).gte('starts_at', from).lt('starts_at', to).or(home).order('starts_at').limit(100),
  ]);
  const failed = fit.error ?? due.error ?? appts.error;
  if (failed) return json({ error: failed.message }, 500);

  const events: AgendaEvent[] = [
    ...((fit.data ?? []) as unknown as Row[]).map((o) => ({ kind: 'fitting' as const, id: o.id, order: o.order_number, client: o.customer?.full_name ?? null, atelier: o.atelier, at: o.fitting_at, time: hm(o.fitting_at!), day: shopDay(new Date(o.fitting_at!)), href: `/${area}/orders/${o.id}` })),
    ...((due.data ?? []) as unknown as Row[]).map((o) => {
      const d = o.due_at ? new Date(o.due_at) : null;
      const time = d ? shopTime(d) : null;
      // midnight = only a day was given
      const timed = d && time && (time.h || time.m) && shopDay(d) === o.estimated_completion;
      return { kind: 'due' as const, id: o.id, order: o.order_number, client: o.customer?.full_name ?? null, atelier: o.atelier, at: timed ? o.due_at : null, time: timed ? hm(o.due_at!) : null, day: o.estimated_completion!, href: `/${area}/orders/${o.id}` };
    }),
    ...((appts.data ?? []) as unknown as Appt[]).map((a) => ({ kind: 'fitting' as const, id: a.id, order: null, client: a.customer?.full_name ?? null, atelier: a.atelier, at: a.starts_at, time: hm(a.starts_at), day: shopDay(new Date(a.starts_at)), href: '/admin/appointments' })),
  ];
  return json({ events });
}
