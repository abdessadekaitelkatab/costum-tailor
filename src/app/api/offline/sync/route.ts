// Offline mode: one client + order typed on the iPad without internet, sent when the internet is back.
// Same checks as the shop screens (same RPCs, as the signed-in staff member). Safe to retry: the order carries
// "[hors-ligne <id>]" in its internal note, and the client / measurement ids already made come back with every answer.
import { errorKey, isAtelier, isMake, makeT, parseDual, type Locale, type TKey } from '@ct/shared';
import { getViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { staffPlaceOrderAction, staffPlaceRetoucheAction } from '@/lib/actions/admin';
import type { QueuedOrder } from '@/lib/offline/types';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const str = (x: unknown, max: number) => String(x ?? '').trim().slice(0, max);
const money = (x: unknown) => { const n = Number(x); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
const marker = (id: string) => `[hors-ligne ${id}]`;
/** Day in Casablanca of an ISO instant (date of the paper sheet). */
const shopDate = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(d); };

export async function POST(req: Request) {
  let q: QueuedOrder;
  try { q = (await req.json()) as QueuedOrder; } catch { return json({ error: 'bad_request' }, 400); }
  const locale = (['fr', 'ar', 'en', 'de'].includes(q?.locale) ? q.locale : 'fr') as Locale;
  const t = makeT(locale);
  const fail = (m: string | undefined, extra: Record<string, unknown> = {}, status = 422) => { const k = errorKey(m); return json({ error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }), ...extra }, status); };
  if (!q || !UUID.test(String(q.id))) return json({ error: 'bad_request' }, 400);

  const v = await getViewer();
  if (!v) return json({ error: t('offline.signInAgain'), auth: true }, 401);
  const sb = await supabaseServer();
  if (!sb) return json({ error: t('common.notConfigured') }, 500);

  // already sent (the answer was lost on the way back): give the same order again
  const { data: found } = await sb.from('orders').select('id,order_number,customer_id').ilike('internal_notes', `%${marker(q.id)}%`).limit(1).maybeSingle();
  if (found) return json({ orderId: found.id, orderNumber: found.order_number, customerId: found.customer_id });

  // 1. the client: chosen from the list, made on an earlier attempt, or new
  let customerId = [q.customerId, q.client?.existingId].find((x) => x && UUID.test(x));
  if (!customerId) {
    const created = shopDate(q.createdAt);
    const { data, error } = await sb.rpc('create_walk_in_client', {
      p_full_name: str(q.client?.fullName, 120), p_phone: str(q.client?.phone, 40) || null, p_email: null,
      p_gender: q.client?.gender === 'women' ? 'women' : 'men', p_notes: null, p_consent: q.client?.consent === true, p_locale: locale, p_unit: 'cm',
      p_date: created && created <= (shopDate(new Date().toISOString()) ?? created) ? created : null,
    });
    if (error) return fail(error.message);
    customerId = data as string;
    await sb.rpc('set_client_intake', { p_id: customerId, p_atelier: isAtelier(q.client?.atelier) ? q.client.atelier : null, p_service: q.service === 'retouche' ? 'retouche' : 'costume', p_make: q.service === 'costume' && isMake(q.costume?.make) ? q.costume!.make : null });
  }
  const keep: Record<string, string> = { customerId };

  const common = { locale, customerId, payment: str(q.payment, 20) || 'cash', notes: str(q.notes, 2000), delivery: 'pickup' as const, address: '', city: '',
    fittingAt: str(q.fittingAt, 16), dueAt: str(q.dueAt, 16), advance: money(q.advance), advanceCurrency: str(q.advanceCurrency, 3) || 'MAD', advanceRate: Number(q.advanceRate) || null };
  let res: { error?: string; orderId?: string };

  if (q.service === 'retouche') {
    const lines = (q.retouche?.lines ?? []).filter((l) => str(l.label, 200)).slice(0, 20).map((l) => ({ label: str(l.label, 200), price: money(l.price) }));
    if (!lines.length) return json({ error: t('offline.needLine'), ...keep }, 422);
    res = await staffPlaceRetoucheAction({ ...common, lines, atelier: str(q.client?.atelier, 20) });
  } else {
    const c = q.costume;
    if (!c || !UUID.test(c.productId)) return json({ error: t('offline.needModel'), ...keep }, 422);
    // 2. measurements: an existing sheet, one made on an earlier attempt, or the numbers typed offline
    let profileId = [q.profileId, c.useProfileId].find((x) => x && UUID.test(x));
    if (!profileId) {
      const typed = Object.entries(c.measurements ?? {}).map(([code, raw]) => ({ code: str(code, 40), x: parseDual(String(raw ?? ''), 'cm') })).filter((m) => m.code && m.x.a != null && !m.x.bad);
      if (!typed.length) return json({ error: t('offline.needMeasures'), ...keep }, 422);
      const { data: prod } = await sb.from('products').select('gender').eq('id', c.productId).maybeSingle();
      const { data: mp, error } = await sb.from('measurement_profiles').insert({ user_id: customerId, name: t('offline.sheetName'), gender: prod?.gender === 'women' ? 'women' : (q.client?.gender === 'women' ? 'women' : 'men'), notes: str(c.measurementNotes, 2000) || null }).select('id').single();
      if (error) return fail(error.message, keep);
      profileId = mp.id as string;
      const { error: e2 } = await sb.from('measurement_values').upsert(typed.map((m) => ({ profile_id: profileId, definition_code: m.code, value_cm: m.x.a!, ...(m.x.b != null ? { value2_cm: m.x.b } : {}) })), { onConflict: 'profile_id,definition_code' });
      if (e2) return fail(e2.message, { ...keep, profileId });
    }
    keep.profileId = profileId!;
    // 3. the fabric by its reference (added to the fabric list if new, as at the counter)
    const ref = str(c.fabricRef, 60);
    if (!ref) return json({ error: t('offline.needFabric'), ...keep }, 422);
    const { data: fabricId, error: fe } = await sb.rpc('ensure_fabric_ref', { p_sku: ref, p_product: c.productId });
    if (fe) return fail(fe.message, keep);
    res = await staffPlaceOrderAction({ ...common, atelier: str(q.client?.atelier, 20), make: str(c.make, 20),
      item: { product_id: c.productId, fabric_id: fabricId as string, selections: { values: [], texts: {} }, quantity: 1, measurement_profile_id: profileId!, agreed_price: money(c.price) || null } });
  }
  if (res.error || !res.orderId) return json({ error: res.error ?? t('common.error'), ...keep }, 422);

  // 4. mark the order: shows staff it was typed offline (and when), and makes a retry find it instead of making a second one
  const typedAt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', dateStyle: 'short', timeStyle: 'short' }).format(new Date(q.createdAt));
  const { data: o } = await sb.from('orders').select('order_number,internal_notes').eq('id', res.orderId).maybeSingle();
  await sb.from('orders').update({ internal_notes: [o?.internal_notes, `${t('offline.typedOffline', { when: typedAt, name: v.full_name || v.email || '' })} ${marker(q.id)}`].filter(Boolean).join('\n') }).eq('id', res.orderId);
  return json({ orderId: res.orderId, orderNumber: o?.order_number ?? null, ...keep });
}
