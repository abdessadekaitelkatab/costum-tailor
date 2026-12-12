import type { Sb } from './supabase/server';

let ready = false;
/** True once the database has the "price agreed with the client" functions (migration 20261212000100).
 *  Until then the price field stays hidden, so an order is never saved at another price than the one typed. */
export async function agreedPriceReady(sb: Sb): Promise<boolean> {
  if (ready) return true;
  const { error } = await sb.rpc('set_item_price', { p_item: '00000000-0000-0000-0000-000000000000', p_price: 0 });
  ready = !(error && (error.code === 'PGRST202' || /could not find the function/i.test(error.message)));
  return ready;
}
