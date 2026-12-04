import { lt, type LText } from '@ct/shared';
import { supabaseServer } from '@/lib/supabase/server';
import { can, getViewer } from '@/lib/auth';

/** Neutralise spreadsheet formulas (CSV injection) and quote every cell. */
const cell = (v: unknown) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
const csv = (head: string[], rows: unknown[][]) => '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
const re = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const v = await getViewer();
  if (!v) return new Response('Unauthorized', { status: 401 });
  const sp = new URL(req.url).searchParams;
  const kind = sp.get('kind');
  const sb = (await supabaseServer())!;
  let body: string, name: string;
  if (kind === 'orders') {
    if (!can(v, 'orders.view_all') && !can(v, 'analytics.view')) return new Response('Forbidden', { status: 403 });
    let q = sb.from('orders').select('order_number,status,created_at,estimated_completion,subtotal,discount,delivery_fee,total,deposit_required,amount_paid,amount_refunded,payment_method,delivery_method,customer:profiles!orders_customer_id_fkey(full_name,email,phone),items:order_items(quantity,product_snapshot,fabric_snapshot)').order('created_at', { ascending: false }).limit(10000);
    if (re.test(sp.get('from') ?? '')) q = q.gte('created_at', sp.get('from')!);
    if (re.test(sp.get('to') ?? '')) q = q.lt('created_at', new Date(new Date(sp.get('to')!).getTime() + 864e5).toISOString());
    if (/^[a-z_]+$/.test(sp.get('status') ?? '')) q = q.eq('status', sp.get('status')!);
    const { data, error } = await q;
    if (error) return new Response('Error', { status: 500 });
    type R = { order_number: string; status: string; created_at: string; estimated_completion: string | null; subtotal: number; discount: number; delivery_fee: number; total: number; deposit_required: number; amount_paid: number; amount_refunded: number; payment_method: string; delivery_method: string; customer: { full_name: string | null; email: string | null; phone: string | null } | null; items: { quantity: number; product_snapshot: { name: LText }; fabric_snapshot: { sku: string } }[] };
    body = csv(['order_number', 'status', 'created_at', 'estimated_completion', 'customer', 'email', 'phone', 'items', 'subtotal', 'discount', 'delivery_fee', 'total', 'deposit_required', 'paid_net', 'payment_method', 'delivery_method'],
      ((data ?? []) as unknown as R[]).map((o) => [o.order_number, o.status, o.created_at, o.estimated_completion, o.customer?.full_name, o.customer?.email, o.customer?.phone,
        o.items.map((i) => `${i.quantity}x ${lt(i.product_snapshot.name, 'fr')} (${i.fabric_snapshot.sku})`).join(' | '), o.subtotal, o.discount, o.delivery_fee, o.total, o.deposit_required, o.amount_paid - o.amount_refunded, o.payment_method, o.delivery_method]));
    name = 'orders';
  } else if (kind === 'customers') {
    if (!can(v, 'customers.view')) return new Response('Forbidden', { status: 403 });
    // Contact data only: body measurements are never exported in bulk.
    const { data } = await sb.from('profiles').select('full_name,email,phone,locale,marketing_consent,created_at,orders:orders!orders_customer_id_fkey(total,status)').eq('role', 'customer').order('created_at').limit(10000);
    type C = { full_name: string | null; email: string | null; phone: string | null; locale: string; marketing_consent: boolean; created_at: string; orders: { total: number; status: string }[] };
    body = csv(['name', 'email', 'phone', 'locale', 'marketing_consent', 'created_at', 'orders', 'total_value'],
      ((data ?? []) as unknown as C[]).map((c) => { const live = c.orders.filter((o) => o.status !== 'cancelled'); return [c.full_name, c.email, c.phone, c.locale, c.marketing_consent ? 'yes' : 'no', c.created_at, live.length, live.reduce((s, o) => s + Number(o.total), 0)]; }));
    name = 'customers';
  } else return new Response('Bad request', { status: 400 });
  return new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="costum-tailor-${name}-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'private, no-store' } });
}
