import 'server-only';
import { lt, type Locale } from '@ct/shared';
import type { Sb } from './supabase/server';
import { SITE_URL } from './supabase/env';

/**
 * Virtual try-on through the Higgsfield API (model bytedance/seedream/v5.0/pro/edit): the client's photo + the model photo
 * + the order's choices -> one image of the client wearing the suit. Off until the server has HF_KEY ("KEY_ID:KEY_SECRET").
 */
const HF_KEY = process.env.HF_KEY ?? process.env.HF_CREDENTIALS ?? '';
const MODEL = process.env.HF_TRYON_MODEL ?? 'bytedance/seedream/v5.0/pro/edit';
export const tryOnConfigured = () => Boolean(HF_KEY);
const hf = (url: string, init?: RequestInit) => fetch(url, { ...init, headers: { Authorization: `Key ${HF_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json', ...(init?.headers ?? {}) }, cache: 'no-store' });

type Detail = { option_name: unknown; value_name: unknown; text_value: string | null; option_code: string };

async function promptFor(sb: Sb, itemId: string | null, orderId: string, locale: Locale) {
  const q = sb.from('order_items').select('id,product_snapshot,fabric_snapshot,product_id, customizations:order_customizations(option_code,option_name,value_name,text_value)').eq('order_id', orderId).order('created_at').limit(1);
  const { data } = itemId ? await sb.from('order_items').select('id,product_snapshot,fabric_snapshot,product_id, customizations:order_customizations(option_code,option_name,value_name,text_value)').eq('id', itemId).limit(1) : await q;
  const it = data?.[0] as { id: string; product_id: string | null; product_snapshot: { name: never; gender?: string }; fabric_snapshot: { name: never; color_hex?: string; composition?: string }; customizations: Detail[] } | undefined;
  if (!it) return null;
  const { data: img } = it.product_id ? await sb.from('product_images').select('external_url,storage_path,sort').eq('product_id', it.product_id).order('sort').limit(1).maybeSingle() : { data: null };
  const modelUrl = img?.external_url ? (img.external_url.startsWith('http') ? img.external_url : `${SITE_URL}${img.external_url}`) : null;
  const details = it.customizations.filter((c) => c.value_name || c.text_value).map((c) => `${lt(c.option_name as never, 'en')}: ${c.text_value ?? lt(c.value_name as never, 'en')}`).join('; ');
  const product = lt(it.product_snapshot.name, 'en'), fabric = lt(it.fabric_snapshot.name, 'en');
  const prompt = [
    'Image 1 is a photo of the client. ' + (modelUrl ? 'Image 2 shows the suit style the client ordered. ' : ''),
    `Create one photorealistic full-length photo of the SAME person from image 1 - keep exactly their face, hair, skin tone, age, body shape and proportions - wearing a made-to-measure ${product}`,
    ` in ${fabric}${it.fabric_snapshot.color_hex ? ` (colour ${it.fabric_snapshot.color_hex})` : ''}${it.fabric_snapshot.composition ? `, ${it.fabric_snapshot.composition}` : ''}.`,
    details ? ` Garment details: ${details}.` : '',
    ' The suit is perfectly tailored to their body, crisp white shirt, elegant dark shoes. Standing pose, front view, plain warm ivory studio background, soft natural light, high-end tailoring lookbook style. No text, no logo.',
  ].join('');
  void locale;
  return { prompt, modelUrl, itemId: it.id };
}

/** Sends the request to Higgsfield and stores its id; the result is fetched later by refreshTryOn. */
export async function submitTryOn(sb: Sb, id: string, locale: Locale): Promise<string | null> {
  const { data: t } = await sb.from('try_ons').select('id,order_id,order_item_id,photo_path').eq('id', id).maybeSingle();
  if (!t) return 'not_found';
  const p = await promptFor(sb, t.order_item_id, t.order_id, locale);
  if (!p) return 'no_item';
  const { data: signed, error: sErr } = await sb.storage.from('private').createSignedUrl(t.photo_path, 60 * 30);
  if (sErr || !signed) return 'photo_unavailable';
  const res = await hf(`https://api.higgsfield.ai/${MODEL}`, { method: 'POST', body: JSON.stringify({ prompt: p.prompt, image_urls: [signed.signedUrl, ...(p.modelUrl ? [p.modelUrl] : [])], resolution: '1.5k', aspect_ratio: '3:4' }) });
  const j = await res.json().catch(() => null) as { request_id?: string; status_url?: string; detail?: unknown; message?: string } | null;
  if (!res.ok || !j?.request_id) {
    const raw = JSON.stringify(j?.detail ?? j?.message ?? j);
    const msg = /not_enough_credits/.test(raw) ? 'Crédit Higgsfield insuffisant : ajoutez du crédit sur open.higgsfield.ai → Billing.' : res.status === 401 ? 'Clé Higgsfield refusée : vérifiez HF_KEY dans Hostinger.' : `HF ${res.status}: ${raw.slice(0, 300)}`;
    await sb.from('try_ons').update({ status: 'failed', error: msg }).eq('id', id);
    return msg;
  }
  await sb.from('try_ons').update({ provider_request_id: j.request_id, provider_status_url: j.status_url ?? `https://api.higgsfield.ai/requests/${j.request_id}/status`, order_item_id: p.itemId }).eq('id', id);
  return null;
}

/** Polls Higgsfield once; when the image is ready it is copied into the client's private folder. */
export async function refreshTryOn(sb: Sb, id: string): Promise<'pending' | 'done' | 'failed'> {
  const { data: t } = await sb.from('try_ons').select('id,customer_id,status,provider_status_url').eq('id', id).maybeSingle();
  if (!t) return 'failed';
  if (t.status !== 'pending') return t.status as 'done' | 'failed';
  if (!t.provider_status_url) return 'pending';
  const res = await hf(t.provider_status_url);
  const j = await res.json().catch(() => null) as { status?: string; images?: { url: string }[]; error?: string } | null;
  const st = j?.status;
  if (st === 'completed' && j?.images?.[0]?.url) {
    const img = await fetch(j.images[0].url, { cache: 'no-store' });
    if (!img.ok) return 'pending';
    const type = img.headers.get('content-type') ?? 'image/jpeg';
    const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
    const path = `${t.customer_id}/tryon/result-${id}.${ext}`;
    const up = await sb.storage.from('private').upload(path, new Uint8Array(await img.arrayBuffer()), { contentType: type, upsert: true });
    if (up.error) { await sb.from('try_ons').update({ status: 'failed', error: `storage: ${up.error.message}` }).eq('id', id); return 'failed'; }
    await sb.from('try_ons').update({ status: 'done', result_path: path, error: null }).eq('id', id);
    return 'done';
  }
  if (st && ['failed', 'nsfw', 'canceled'].includes(st)) {
    await sb.from('try_ons').update({ status: 'failed', error: st === 'nsfw' ? 'Image refusée par le filtre de contenu' : (j?.error ?? st) }).eq('id', id);
    return 'failed';
  }
  return 'pending';
}
