'use server';
import { revalidatePath } from 'next/cache';
import { errorKey, isAtelier, isMoneyMethod, isPhotoKind, isStockKind, isSupplyCategory, isSupplyUnit, makeT, type Locale, type TKey } from '@ct/shared';
import { supabaseServer } from '../supabase/server';

export type StockState = { error?: string; ok?: string } | undefined;
const L = (fd: FormData): Locale => (['fr', 'ar', 'en', 'de'].includes(String(fd.get('locale'))) ? String(fd.get('locale')) : 'fr') as Locale;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const num = (x: string) => (x ? Number(x.replace(/\s/g, '').replace(',', '.')) : NaN);
const UUID = /^[0-9a-f-]{36}$/i;
const fail = (t: ReturnType<typeof makeT>, m?: string) => { const k = errorKey(m); return { error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) }; };
const back = (fd: FormData, locale: Locale) => {
  const id = s(fd, 'order_id'), area = s(fd, 'area') === 'workshop' ? 'workshop' : 'admin';
  if (UUID.test(id)) revalidatePath(`/${locale}/${area}/orders/${id}`);
  revalidatePath(`/${locale}/admin/stock`);
};

/** One stock movement. The fabric is given by its reference (typed at the counter), the order by its number or id. */
export async function recordMovement(_: StockState, fd: FormData): Promise<StockState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const kind = s(fd, 'kind');
  if (!isStockKind(kind)) return fail(t, 'invalid_items');
  let fabric: string | null = null, supply: string | null = null;
  if (s(fd, 'supply_id')) { if (!UUID.test(s(fd, 'supply_id'))) return fail(t, 'not_found'); supply = s(fd, 'supply_id'); }
  else {
    const ref = s(fd, 'fabric_ref').replace(/\s+/g, ' ').toUpperCase();
    const byId = UUID.test(s(fd, 'fabric_id')) ? s(fd, 'fabric_id') : null;
    const { data: f } = byId ? await sb.from('fabrics').select('id').eq('id', byId).maybeSingle() : await sb.from('fabrics').select('id').ilike('sku', ref.replace(/[%_]/g, '')).maybeSingle();
    if (!f) return { error: t('stock.unknownRef') };
    fabric = f.id as string;
  }
  let order: string | null = UUID.test(s(fd, 'order_id')) ? s(fd, 'order_id') : null;
  const num_ = s(fd, 'order_number').toUpperCase();
  if (!order && num_) {
    const { data: o } = await sb.from('orders').select('id').ilike('order_number', `%${num_.replace(/[%_]/g, '')}%`).limit(2);
    if (!o || o.length !== 1) return { error: t('stock.unknownOrder') };
    order = o[0].id as string;
  }
  const qty = num(s(fd, 'qty')), cost = num(s(fd, 'unit_cost'));
  if (!Number.isFinite(qty)) return fail(t, 'invalid_quantity');
  const atelier = s(fd, 'atelier'), pay = s(fd, 'pay_method');
  const { error } = await sb.rpc('record_stock_movement', {
    p_fabric: fabric, p_supply: supply, p_kind: kind, p_qty: Math.round(qty * 100) / 100,
    p_unit_cost: Number.isFinite(cost) ? Math.round(cost * 100) / 100 : null, p_supplier: UUID.test(s(fd, 'supplier_id')) ? s(fd, 'supplier_id') : null,
    p_order: order, p_atelier: isAtelier(atelier) ? atelier : null, p_note: s(fd, 'note').slice(0, 500) || null,
    p_pay_method: kind === 'purchase' && isMoneyMethod(pay) ? pay : null,
  });
  if (error) return fail(t, error.message);
  back(fd, locale);
  return { ok: t('stock.saved') };
}

export async function addSupply(_: StockState, fd: FormData): Promise<StockState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const name = s(fd, 'name').slice(0, 120), category = s(fd, 'category'), unit = s(fd, 'unit');
  const reorder = num(s(fd, 'reorder_level') || '0'), cost = num(s(fd, 'unit_cost'));
  if (!name) return fail(t, 'invalid_name');
  if (!isSupplyCategory(category) || !isSupplyUnit(unit) || !(reorder >= 0)) return fail(t, 'invalid_items');
  const { error } = await sb.from('supplies').insert({ name, category, unit, reorder_level: reorder, unit_cost: Number.isFinite(cost) && cost >= 0 ? cost : null, supplier_id: UUID.test(s(fd, 'supplier_id')) ? s(fd, 'supplier_id') : null });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/stock`);
  return { ok: t('stock.created') };
}

export async function saveQc(_: StockState, fd: FormData): Promise<StockState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const { data, error } = await sb.rpc('save_order_qc', { p_order: s(fd, 'order_id'), p_checks: fd.getAll('checks').map(String).slice(0, 20), p_note: s(fd, 'note').slice(0, 1000) || null });
  if (error) return fail(t, error.message);
  back(fd, locale);
  return { ok: data ? t('qc.savedPassed') : t('qc.saved') };
}

export async function transferOrder(_: StockState, fd: FormData): Promise<StockState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const to = s(fd, 'to');
  if (!isAtelier(to)) return fail(t, 'invalid_atelier');
  const { error } = await sb.rpc('transfer_order', { p_order: s(fd, 'order_id'), p_to: to, p_note: s(fd, 'note').slice(0, 500) || null });
  if (error) return fail(t, error.message);
  back(fd, locale);
  return { ok: t('common.saved') };
}

export async function receiveTransfer(_: StockState, fd: FormData): Promise<StockState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const { error } = await sb.rpc('receive_transfer', { p_transfer: s(fd, 'transfer_id') });
  if (error) return fail(t, error.message);
  back(fd, locale);
  revalidatePath(`/${locale}/workshop`);
  return { ok: t('common.saved') };
}

/** Saves the photo row once the file is in the staff member's private folder (<uid>/photos/<client>/...). */
export async function addPhoto(input: { locale: Locale; customerId: string; orderId?: string | null; path: string; kind: string; caption: string; area?: string }): Promise<{ error?: string }> {
  const locale = (['fr', 'ar', 'en', 'de'].includes(input.locale) ? input.locale : 'fr') as Locale, t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  if (!UUID.test(input.customerId) || (input.orderId && !UUID.test(input.orderId)) || !isPhotoKind(input.kind) || input.path.length > 300) return fail(t, 'invalid_items');
  const { error } = await sb.from('photos').insert({ customer_id: input.customerId, order_id: input.orderId || null, path: input.path, kind: input.kind, caption: input.caption.trim().slice(0, 200) || null });
  if (error) return fail(t, error.message);
  if (input.orderId) revalidatePath(`/${locale}/${input.area === 'workshop' ? 'workshop' : 'admin'}/orders/${input.orderId}`);
  revalidatePath(`/${locale}/admin/customers/${input.customerId}`);
  return {};
}

export async function deletePhoto(input: { locale: Locale; id: string }): Promise<{ error?: string }> {
  const locale = (['fr', 'ar', 'en', 'de'].includes(input.locale) ? input.locale : 'fr') as Locale, t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const { data: p } = await sb.from('photos').select('path,customer_id,order_id').eq('id', input.id).maybeSingle();
  if (!p) return fail(t, 'not_found');
  const { error } = await sb.from('photos').delete().eq('id', input.id);
  if (error) return fail(t, error.message);
  await sb.storage.from('private').remove([p.path as string]);
  revalidatePath(`/${locale}/admin/customers/${p.customer_id}`);
  if (p.order_id) { revalidatePath(`/${locale}/admin/orders/${p.order_id}`); revalidatePath(`/${locale}/workshop/orders/${p.order_id}`); }
  return {};
}
