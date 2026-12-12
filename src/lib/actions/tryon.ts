'use server';
import { makeT, type Locale } from '@ct/shared';
import { supabaseServer } from '../supabase/server';
import { refreshTryOn, submitTryOn, tryOnConfigured } from '../tryon';

export interface TryOnView { id: string; status: 'pending' | 'done' | 'failed'; error: string | null; photoUrl: string | null; resultUrl: string | null; created_at: string }

async function sign(sb: NonNullable<Awaited<ReturnType<typeof supabaseServer>>>, path: string | null) {
  if (!path) return null;
  const { data } = await sb.storage.from('private').createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
}

export async function listTryOns(orderId: string): Promise<TryOnView[]> {
  const sb = await supabaseServer(); if (!sb) return [];
  const { data } = await sb.from('try_ons').select('id,status,error,photo_path,result_path,created_at').eq('order_id', orderId).order('created_at', { ascending: false }).limit(12);
  return Promise.all((data ?? []).map(async (r) => ({ id: r.id, status: r.status as TryOnView['status'], error: r.error, created_at: r.created_at, photoUrl: await sign(sb, r.photo_path), resultUrl: await sign(sb, r.result_path) })));
}

/** Staff: the client's photo was just uploaded to <customer>/tryon/; record consent and start the render. */
export async function startTryOn(locale: Locale, orderId: string, photoPath: string, consent: boolean): Promise<{ error?: string; id?: string }> {
  const t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  if (!consent) return { error: t('tryon.consentRequired') };
  if (!tryOnConfigured()) return { error: t('tryon.notConfigured') };
  const { data: o } = await sb.from('orders').select('id,customer_id').eq('id', orderId).maybeSingle();
  if (!o || !photoPath.startsWith(`${o.customer_id}/tryon/`)) return { error: t('common.error') };
  const { data: { user } } = await sb.auth.getUser();
  const { data: row, error } = await sb.from('try_ons').insert({ order_id: o.id, customer_id: o.customer_id, photo_path: photoPath, consent_at: new Date().toISOString(), created_by: user?.id }).select('id').single();
  if (error) return { error: `${t('common.error')} (${error.message})` };
  const e = await submitTryOn(sb, row.id, locale);
  if (e) return { error: `${t('tryon.failed')} ${e}`, id: row.id };
  return { id: row.id };
}

export async function pollTryOn(id: string) {
  const sb = await supabaseServer(); if (!sb) return 'failed' as const;
  return refreshTryOn(sb, id);
}

export async function deleteTryOn(id: string) {
  const sb = await supabaseServer(); if (!sb) return;
  const { data: r } = await sb.from('try_ons').select('photo_path,result_path').eq('id', id).maybeSingle();
  if (!r) return;
  await sb.storage.from('private').remove([r.photo_path, ...(r.result_path ? [r.result_path] : [])]);
  await sb.from('try_ons').delete().eq('id', id);
}
