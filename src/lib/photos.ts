import type { Sb } from './supabase/server';

export interface PhotoView { id: string; url: string | null; kind: string; caption: string | null; created_at: string; created_by: string | null; order_id: string | null }

/** Staff photos of a client or of one order, with short-lived signed links (private bucket). */
export async function loadPhotos(sb: Sb, by: { customerId?: string; orderId?: string }): Promise<PhotoView[]> {
  let q = sb.from('photos').select('id,path,kind,caption,created_at,created_by,order_id').order('created_at', { ascending: false }).limit(60);
  if (by.orderId) q = q.eq('order_id', by.orderId); else if (by.customerId) q = q.eq('customer_id', by.customerId); else return [];
  const { data, error } = await q;
  if (error || !data?.length) return [];
  const { data: signed } = await sb.storage.from('private').createSignedUrls(data.map((p) => p.path as string), 3600);
  return data.map((p, i) => ({ id: p.id as string, url: signed?.[i]?.signedUrl ?? null, kind: p.kind as string, caption: p.caption as string | null, created_at: p.created_at as string, created_by: p.created_by as string | null, order_id: p.order_id as string | null }));
}
