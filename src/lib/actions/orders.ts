'use server';
import { errorKey, makeT, type BagItem, type Locale, type TKey } from '@ct/shared';
import { supabaseServer } from '../supabase/server';

export async function placeOrderAction(input: { locale: Locale; items: BagItem[]; delivery: 'pickup' | 'delivery'; addressId: string | null; payment: string; notes: string }): Promise<{ error?: string; orderNumber?: string }> {
  const t = makeT(input.locale);
  const sb = await supabaseServer();
  if (!sb) return { error: t('common.notConfigured') };
  const items = input.items.slice(0, 10).map((i) => ({ product_id: i.product_id, fabric_id: i.fabric_id, selections: i.selections, quantity: i.quantity, measurement_profile_id: i.measurement_profile_id, design_id: i.design_id ?? null }));
  const { data, error } = await sb.rpc('place_order', { p_items: items, p_delivery_method: input.delivery, p_address_id: input.delivery === 'delivery' ? input.addressId : null, p_payment_method: input.payment, p_notes: input.notes.slice(0, 2000) || null, p_locale: input.locale });
  if (error) { const k = errorKey(error.message); return { error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) }; }
  return { orderNumber: (data as { order_number: string }).order_number };
}
