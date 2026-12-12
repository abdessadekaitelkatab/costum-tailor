'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { addressSchema, errorKey, makeT, type Locale, type TKey } from '@ct/shared';
import { supabaseServer } from '../supabase/server';

export type ActState = { error?: string; ok?: string } | undefined;
const L = (fd: FormData): Locale => (['fr', 'ar', 'en', 'de'].includes(String(fd.get('locale'))) ? String(fd.get('locale')) : 'fr') as Locale;
async function ctx(fd: FormData) {
  const locale = L(fd); const t = makeT(locale);
  const sb = await supabaseServer();
  if (!sb) return { locale, t, sb: null, uid: null };
  const { data: { user } } = await sb.auth.getUser();
  return { locale, t, sb, uid: user?.id ?? null };
}
const msg = (t: ReturnType<typeof makeT>, m?: string) => { const k = errorKey(m); return t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }); };

export async function createMeasurementProfile(_: ActState, fd: FormData): Promise<ActState> {
  const { locale, t, sb, uid } = await ctx(fd);
  if (!sb || !uid) return { error: t('err.auth_required') };
  const gender = fd.get('gender') === 'women' ? 'women' : 'men';
  const name = String(fd.get('name') ?? '').trim().slice(0, 80);
  if (!name) return { error: t('common.required') };
  const num = (k: string) => { const v = Number(String(fd.get(k) ?? '').replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : null; };
  const fit = ['slim', 'regular', 'relaxed'].includes(String(fd.get('fit'))) ? String(fd.get('fit')) : null;
  const { data, error } = await sb.from('measurement_profiles').insert({ user_id: uid, name, gender, height_cm: num('height'), weight_kg: num('weight'), fit_preference: fit }).select('id').single();
  if (error) return { error: msg(t, error.message) };
  const q = new URLSearchParams(); const parts = fd.get('parts'); const next = fd.get('next');
  if (parts) q.set('parts', String(parts)); if (next) q.set('next', String(next));
  redirect(`/${locale}/account/measurements/${data.id}${q.size ? `?${q}` : ''}`);
}

export async function deleteMeasurementProfile(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  await sb?.from('measurement_profiles').delete().eq('id', String(fd.get('id')));
  revalidatePath(`/${locale}/account/measurements`);
}

export async function saveAddress(_: ActState, fd: FormData): Promise<ActState> {
  const { locale, t, sb, uid } = await ctx(fd);
  if (!sb || !uid) return { error: t('err.auth_required') };
  const p = addressSchema.safeParse({ label: fd.get('label') ?? '', recipient: fd.get('recipient'), phone: fd.get('phone') ?? '', line1: fd.get('line1'), line2: fd.get('line2') ?? '', city: fd.get('city'), postal_code: fd.get('postal_code') ?? '', country: fd.get('country') || 'MA', is_default: fd.get('is_default') === 'on' });
  if (!p.success) return { error: t('common.error') };
  const { error } = await sb.from('addresses').insert({ ...p.data, user_id: uid });
  if (error) return { error: msg(t, error.message) };
  revalidatePath(`/${locale}/account/addresses`); revalidatePath(`/${locale}/checkout`);
  return { ok: t('common.saved') };
}
export async function deleteAddress(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  await sb?.from('addresses').delete().eq('id', String(fd.get('id')));
  revalidatePath(`/${locale}/account/addresses`);
}

export async function updateProfile(_: ActState, fd: FormData): Promise<ActState> {
  const { locale, t, sb, uid } = await ctx(fd);
  if (!sb || !uid) return { error: t('err.auth_required') };
  const pref = ['fr', 'ar', 'en', 'de'].includes(String(fd.get('pref_locale'))) ? String(fd.get('pref_locale')) : locale;
  const { error } = await sb.from('profiles').update({
    full_name: String(fd.get('full_name') ?? '').trim().slice(0, 120) || null, phone: String(fd.get('phone') ?? '').trim().slice(0, 30) || null,
    locale: pref, unit_pref: fd.get('unit_pref') === 'in' ? 'in' : 'cm', marketing_consent: fd.get('marketing') === 'on',
  }).eq('id', uid);
  if (error) return { error: msg(t, error.message) };
  revalidatePath(`/${locale}/account`, 'layout');
  return { ok: t('common.saved') };
}

export async function requestAlteration(_: ActState, fd: FormData): Promise<ActState> {
  const { locale, t, sb } = await ctx(fd);
  if (!sb) return { error: t('err.auth_required') };
  const d = String(fd.get('description') ?? '').trim();
  if (d.length < 3) return { error: t('common.required') };
  const { error } = await sb.rpc('request_alteration', { p_order: String(fd.get('order_id')), p_description: d });
  if (error) return { error: msg(t, error.message) };
  revalidatePath(`/${locale}/account`, 'layout');
  return { ok: t('account.alterationSent') };
}

export async function markNotificationsRead(fd: FormData) {
  const { locale, sb, uid } = await ctx(fd);
  if (sb && uid) await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', uid).is('read_at', null);
  revalidatePath(`/${locale}/account/notifications`);
}

export async function bookAppointment(_: ActState, fd: FormData): Promise<ActState> {
  const { locale, t, sb, uid } = await ctx(fd);
  if (!sb || !uid) return { error: t('err.auth_required') };
  const { error } = await sb.rpc('book_appointment', { p_starts: String(fd.get('slot')), p_kind: String(fd.get('kind')), p_order: (fd.get('order_id') as string) || null, p_note: String(fd.get('note') ?? '').slice(0, 1000) || null });
  if (error) return { error: msg(t, error.message) };
  revalidatePath(`/${locale}/account/appointments`); revalidatePath(`/${locale}/appointments`);
  return { ok: t('appt.booked') };
}
export async function cancelAppointment(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  await sb?.rpc('cancel_my_appointment', { p_id: String(fd.get('id')) });
  revalidatePath(`/${locale}/account/appointments`);
}

export async function claimWalkInRecord(_: ActState, fd: FormData): Promise<ActState> {
  const { locale, t, sb, uid } = await ctx(fd);
  if (!sb || !uid) return { error: t('err.auth_required') };
  const code = String(fd.get('code') ?? '').replace(/[\s-]/g, '').toUpperCase().slice(0, 20);
  if (!code) return { error: t('common.required') };
  const { data, error } = await sb.rpc('claim_walk_in_profile', { p_code: code });
  if (error) return { error: msg(t, error.message) };
  revalidatePath(`/${locale}/account`, 'layout');
  return { ok: t('shop.linked', { n: (data as { orders: number }).orders }) };
}
