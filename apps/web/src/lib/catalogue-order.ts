import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { catalogueModel, cataloguePhoto, catalogueSetsButtons, type CatalogueModel, type CataloguePhoto } from '@ct/shared';
import type { Sb } from './supabase/server';

/** False until the database has the catalogue number column (migration 20261223000100): the number is then refused up front
 *  instead of being lost on a saved order. */
export async function catalogueReady(sb: Sb): Promise<boolean> {
  const { error } = await sb.from('order_items').select('catalog_model').limit(1);
  return !error;
}

/** Writes (or clears, with null) the catalogue number of one order line. */
export async function setCatalogueModel(sb: Sb, itemId: string, key: string | null) {
  const m = catalogueModel(key);
  return sb.rpc('set_item_catalog_model', { p_item: itemId, p_model: m?.key ?? null, p_drop_buttons: m ? catalogueSetsButtons(m) : false });
}

/** Catalogue numbers of an order's lines. Read alone, so a database without the column never empties the order page. */
export async function catalogueKeys(sb: Sb, orderId: string): Promise<Map<string, string>> {
  const { data } = await sb.from('order_items').select('id,catalog_model').eq('order_id', orderId);
  return new Map(((data ?? []) as { id: string; catalog_model: string | null }[]).filter((r) => r.catalog_model).map((r) => [r.id, r.catalog_model!]));
}

/** A catalogue photo for a PDF: from the app's own public folder, else over HTTP (hosts that serve public/ apart). Null rather than a failed PDF. */
export async function cataloguePhotoBytes(m: CatalogueModel, kind: CataloguePhoto, origin: string): Promise<Uint8Array | null> {
  const url = cataloguePhoto(m, kind);
  try { return await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), 'public', url)); } catch { /* not on this disk */ }
  try {
    const r = await fetch(new URL(url, origin), { signal: AbortSignal.timeout(5000) });
    return r.ok && (r.headers.get('content-type') ?? '').includes('image/jpeg') ? new Uint8Array(await r.arrayBuffer()) : null;
  } catch { return null; }
}
