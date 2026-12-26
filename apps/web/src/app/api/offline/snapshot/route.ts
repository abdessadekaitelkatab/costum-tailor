// Offline mode: everything the iPad keeps to work without internet (orders, clients, measurements, models).
// Read as the signed-in staff member, so Row Level Security decides what is included. Never cached by the server.
import { getViewer, can } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getFxRates, getPaymentMethods } from '@/lib/catalog';
import type { OfflineClient, OfflineOrder, OfflineProfile, Snapshot } from '@/lib/offline/types';

export const dynamic = 'force-dynamic';
const PAGE = 1000, MAX = 20000;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store, private' } });

/** PostgREST returns at most 1000 rows per request: read page by page. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < MAX; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

export async function GET() {
  const v = await getViewer();
  if (!v) return json({ error: 'auth_required' }, 401);
  if (!v.isStaff) return json({ error: 'not_allowed' }, 403);
  const sb = (await supabaseServer())!;
  const c = {
    orders: can(v, 'orders.view_all'), clients: can(v, 'customers.view'), measurements: can(v, 'measurements.manage') || can(v, 'customers.view'),
    manage: can(v, 'orders.manage'), payments: can(v, 'payments.manage'),
  };
  try {
    const since = new Date(Date.now() - 120 * 864e5).toISOString();
    type ORow = Omit<OfflineOrder, 'paid' | 'items'> & { amount_paid: number; amount_refunded: number; items: { product_snapshot: { name?: unknown } | null; fabric_snapshot: { sku?: string; name?: unknown } | null; quantity: number; line_total: number }[] };
    const sel = 'id,order_number,status,customer_id,created_at,fitting_at,due_at,estimated_completion,total,amount_paid,amount_refunded,atelier,service,make,retouche_lines,customer_notes,items:order_items(product_snapshot,fabric_snapshot,quantity,line_total)';
    const [open, recent, clients, profiles, values, defs, products, statuses, pms, rates] = await Promise.all([
      c.orders ? all<ORow>((a, b) => sb.from('orders').select(sel).not('status', 'in', '(delivered,cancelled)').order('created_at', { ascending: false }).range(a, b)) : [],
      c.orders ? all<ORow>((a, b) => sb.from('orders').select(sel).in('status', ['delivered', 'cancelled']).gte('created_at', since).order('created_at', { ascending: false }).range(a, b)) : [],
      c.clients ? all<OfflineClient>((a, b) => sb.from('profiles').select('id,full_name,phone,email,created_at,atelier,service_request,make_request').eq('role', 'customer').order('created_at', { ascending: false }).range(a, b)) : [],
      c.measurements ? all<Omit<OfflineProfile, 'values'>>((a, b) => sb.from('measurement_profiles').select('id,user_id,name,gender,notes,created_at').order('created_at', { ascending: false }).range(a, b)) : [],
      c.measurements ? all<{ profile_id: string; definition_code: string; value_cm: number; value2_cm: number | null }>((a, b) => sb.from('measurement_values').select('profile_id,definition_code,value_cm,value2_cm').order('profile_id').order('definition_code').range(a, b)) : [],
      sb.from('measurement_definitions').select('code,genders,parts,name,sort').eq('active', true).order('sort'),
      sb.from('products').select('id,slug,gender,name,parts').eq('active', true).order('slug'),
      sb.from('order_statuses').select('code,name,sort').order('sort'),
      getPaymentMethods(), getFxRates(),
    ]);
    const byProfile = new Map<string, Record<string, [number, number | null]>>();
    for (const x of values) {
      const m = byProfile.get(x.profile_id) ?? {};
      m[x.definition_code] = [Number(x.value_cm), x.value2_cm == null ? null : Number(x.value2_cm)];
      byProfile.set(x.profile_id, m);
    }
    const orders: OfflineOrder[] = [...open, ...recent].map(({ amount_paid, amount_refunded, items, ...o }) => ({
      ...o, total: Number(o.total), paid: Number(amount_paid) - Number(amount_refunded),
      items: (items ?? []).map((i) => ({ product: (i.product_snapshot?.name ?? null) as OfflineOrder['items'][number]['product'], fabric: i.fabric_snapshot?.sku ?? null, quantity: i.quantity, line_total: Number(i.line_total) })),
    }));
    const snap: Snapshot = {
      version: 1, userId: v.id, userName: v.full_name || v.email || '', at: new Date().toISOString(), can: c,
      orders, clients, profiles: profiles.map((p) => ({ ...p, values: byProfile.get(p.id) ?? {} })),
      definitions: (defs.data ?? []) as Snapshot['definitions'], products: (products.data ?? []) as Snapshot['products'], statuses: (statuses.data ?? []) as Snapshot['statuses'],
      payments: pms.filter((p) => p.enabled).map((p) => p.code), rates,
    };
    return json(snap);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'error' }, 500);
  }
}
