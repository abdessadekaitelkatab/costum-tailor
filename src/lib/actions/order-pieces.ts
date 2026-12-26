'use server';
import { revalidatePath } from 'next/cache';
import { errorKey, makeT, type Locale, type TKey } from '@ct/shared';
import { supabaseServer } from '../supabase/server';
import { orderErrorMessage } from '../order-errors';
import { agreedPrice } from '../agreed-price';
import { agreedPriceReady } from '../price-ready';
import { catalogueReady, setCatalogueModel } from '../catalogue-order';

export type PieceState = { error?: string; ok?: string } | undefined;
const toLocale = (x: unknown): Locale => (['fr', 'ar', 'en', 'de'].includes(String(x)) ? String(x) : 'fr') as Locale;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const fail = (t: ReturnType<typeof makeT>, m?: string) => { const k = errorKey(m); return { error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) }; };
const UUID = /^[0-9a-f-]{36}$/i;
/** Changes the price of one piece of a saved order (checked on the server: open order, not invoiced, not below what was paid). */
export async function setItemPrice(input: { locale: Locale; orderId: string; itemId: string; price: string }): Promise<{ error?: string; ok?: string }> {
  const locale = toLocale(input.locale), t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  if (!UUID.test(input.itemId)) return fail(t, 'not_found');
  const price = agreedPrice(input.price);
  if (price === null) return fail(t, 'invalid_amount');
  const { error } = await sb.rpc('set_item_price', { p_item: input.itemId, p_price: price });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/orders/${input.orderId}`);
  return { ok: t('price.saved') };
}

/** Adds one configured piece to a saved order (priced and checked by staff_add_order_item on the server). */
export async function addOrderPieceAction(input: { locale: Locale; orderId: string; item: { product_id: string; fabric_id: string; selections: unknown; quantity: number; measurement_profile_id: string; agreed_price?: number | null; catalogue?: string | null }; clientFabric?: { description: string; meters: number | null } | null }): Promise<{ error?: string; orderId?: string; noNumber?: boolean }> {
  const locale = toLocale(input.locale), t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  if (!UUID.test(input.orderId)) return fail(t, 'not_found');
  const ready = await agreedPriceReady(sb);
  if (agreedPrice(input.item.agreed_price) !== null && !ready) return { error: t('common.error') };
  if (ready && agreedPrice(input.item.agreed_price) === null) return { error: t('err.price_required') };
  const { catalogue, ...item } = input.item;
  if (catalogue && !(await catalogueReady(sb))) return { error: t('cat.notReady') };
  const { data, error } = await sb.rpc('staff_add_order_item', { p_order: input.orderId, p_item: { ...item, agreed_price: agreedPrice(input.item.agreed_price) } });
  if (error) return { error: await orderErrorMessage(sb, locale, error.message) };
  const itemId = (data as { item_id: string }).item_id;
  const cf = input.clientFabric;
  if (cf && cf.description.trim()) {
    const m = typeof cf.meters === 'number' && cf.meters > 0 && cf.meters <= 99 ? Math.round(cf.meters * 100) / 100 : null;
    await sb.rpc('set_item_client_fabric', { p_item: itemId, p_description: cf.description.trim().slice(0, 200), p_meters: m });
  }
  const noNumber = catalogue ? Boolean((await setCatalogueModel(sb, itemId, catalogue)).error) : false;
  revalidatePath(`/${locale}/admin/orders/${input.orderId}`);
  return { orderId: input.orderId, noNumber };
}

/** Rewrites one piece of a saved order in place (model, fabric, options, quantity, price, profile), checked by staff_update_order_item. */
export async function updateOrderPieceAction(input: { locale: Locale; orderId: string; itemId: string; item: { product_id: string; fabric_id: string; selections: unknown; quantity: number; measurement_profile_id: string; agreed_price?: number | null; catalogue?: string | null }; clientFabric?: { description: string; meters: number | null } | null }): Promise<{ error?: string; measures?: string; noNumber?: boolean }> {
  const locale = toLocale(input.locale), t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  if (!UUID.test(input.orderId) || !UUID.test(input.itemId)) return fail(t, 'not_found');
  if (agreedPrice(input.item.agreed_price) === null) return { error: t('err.price_required') };
  const { catalogue, ...item } = input.item;
  const numbers = await catalogueReady(sb);
  if (catalogue && !numbers) return { error: t('cat.notReady') };
  const { data, error } = await sb.rpc('staff_update_order_item', { p_item: input.itemId, p_piece: { ...item, agreed_price: agreedPrice(input.item.agreed_price) } });
  if (error) return { error: await orderErrorMessage(sb, locale, error.message) };
  const cf = input.clientFabric;
  if (cf && cf.description.trim()) {
    const m = typeof cf.meters === 'number' && cf.meters > 0 && cf.meters <= 99 ? Math.round(cf.meters * 100) / 100 : null;
    await sb.rpc('set_item_client_fabric', { p_item: input.itemId, p_description: cf.description.trim().slice(0, 200), p_meters: m });
  }
  // always written: a piece moved to a model without a number loses the old one
  const noNumber = numbers ? Boolean((await setCatalogueModel(sb, input.itemId, catalogue ?? null)).error) : false;
  revalidatePath(`/${locale}/admin/orders/${input.orderId}`);
  return { measures: (data as { measures?: string } | null)?.measures, noNumber };
}

/** The jobs and prices of an alteration (retouche) order. */
export async function updateRetoucheAction(input: { locale: Locale; orderId: string; lines: { label: string; price: number }[] }): Promise<{ error?: string; ok?: string }> {
  const locale = toLocale(input.locale), t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  if (!UUID.test(input.orderId)) return fail(t, 'not_found');
  const lines = input.lines.filter((l) => l.label.trim()).slice(0, 20).map((l) => ({ label: l.label.trim().slice(0, 200), price: Number.isFinite(l.price) && l.price >= 0 ? Math.round(l.price * 100) / 100 : 0 }));
  const { error } = await sb.rpc('staff_update_retouche', { p_order: input.orderId, p_lines: lines });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/orders/${input.orderId}`);
  return { ok: t('common.saved') };
}

export async function removeOrderPiece(_: PieceState, fd: FormData): Promise<PieceState> {
  const locale = toLocale(fd.get('locale')), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const { error } = await sb.rpc('staff_remove_order_item', { p_item: s(fd, 'item_id') });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/orders/${s(fd, 'order_id')}`);
  return { ok: t('piece.removed') };
}

export async function setOrderGroup(_: PieceState, fd: FormData): Promise<PieceState> {
  const locale = toLocale(fd.get('locale')), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const { error } = await sb.rpc('set_order_group', { p_order: s(fd, 'order_id'), p_label: s(fd, 'group').slice(0, 80) || null });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/orders/${s(fd, 'order_id')}`);
  return { ok: t('common.saved') };
}
