'use server';
import { revalidatePath } from 'next/cache';
import { errorKey, makeT, type Locale, type TKey } from '@ct/shared';
import { supabaseServer } from '../supabase/server';

export type RemindState = { error?: string; ok?: string } | undefined;
const loc = (x: unknown): Locale => (['fr', 'ar', 'en', 'de'].includes(String(x)) ? String(x) : 'fr') as Locale;
const fail = (t: ReturnType<typeof makeT>, m?: string) => { const k = errorKey(m); return { error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) }; };
const UUID = /^[0-9a-f-]{36}$/i;
const KINDS = ['fitting', 'ready', 'deposit', 'birthday', 'review', 'campaign'];

/** Notes that a WhatsApp reminder was opened for this client (so the team sees it was sent). */
export async function logReminder(input: { locale: Locale; customerId: string; orderId?: string | null; kind: string }): Promise<{ error?: string }> {
  const t = makeT(loc(input.locale)), sb = await supabaseServer();
  if (!sb) return fail(t);
  if (!UUID.test(input.customerId) || (input.orderId && !UUID.test(input.orderId)) || !KINDS.includes(input.kind)) return fail(t, 'invalid_items');
  const { error } = await sb.rpc('log_reminder', { p_customer: input.customerId, p_order: input.orderId || null, p_kind: input.kind, p_channel: 'whatsapp' });
  return error ? fail(t, error.message) : {};
}

export async function setBirthday(_: RemindState, fd: FormData): Promise<RemindState> {
  const locale = loc(fd.get('locale')), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const d = String(fd.get('birthday') ?? '').trim();
  if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return fail(t, 'invalid_date');
  const id = String(fd.get('customer_id') ?? '');
  const { error } = await sb.rpc('set_client_birthday', { p_customer: id, p_birthday: d || null });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/customers/${id}`);
  return { ok: t('common.saved') };
}

/** Staff record whether the client agrees to receive birthday wishes and offers (Law 09-08). */
export async function setConsent(_: RemindState, fd: FormData): Promise<RemindState> {
  const locale = loc(fd.get('locale')), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const id = String(fd.get('customer_id') ?? '');
  if (!UUID.test(id)) return fail(t, 'not_found');
  const { error } = await sb.rpc('set_client_consent', { p_customer: id, p_consent: fd.get('consent') === 'on' });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/customers/${id}`);
  return { ok: t('loyal.consentSaved') };
}
