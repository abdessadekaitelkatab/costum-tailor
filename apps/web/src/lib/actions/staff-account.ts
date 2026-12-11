'use server';
import { randomInt } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { isAtelier, makeT, type Locale } from '@ct/shared';
import { supabaseServer } from '../supabase/server';
import { SITE_URL, SUPABASE_ANON_KEY, SUPABASE_URL } from '../supabase/env';

export interface StaffAccountResult { error?: string; email?: string; password?: string; id?: string }
const ALPHA = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Admin creates a team account (e.g. the workshop): signed up with the public key and a temporary password shown once,
 *  then given its staff role by the signed-in admin (role changes stay guarded by employees.manage + rank). */
export async function createStaffAccount(locale: Locale, input: { name: string; email: string; role: string; jobTitle: string }): Promise<StaffAccountResult> {
  const t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  const { data: allowed } = await sb.rpc('has_permission', { p: 'employees.manage' });
  if (!allowed) return { error: t('err.not_allowed') };
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !input.name.trim() || !input.role || input.role === 'customer') return { error: t('common.error') };
  const { data: exists } = await sb.from('profiles').select('id').ilike('email', email).maybeSingle();
  if (exists) return { error: t('admin.staffExists') };
  const password = Array.from({ length: 10 }, () => ALPHA[randomInt(ALPHA.length)]).join('');
  const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: su, error: se } = await anon.auth.signUp({ email, password, options: { data: { full_name: input.name.trim(), locale, privacy_consent: true } } });
  if (se || !su.user) return { error: se?.status === 429 ? t('shop.accountRateLimit') : t('common.error') };
  if (!su.user.identities?.length) return { error: t('admin.staffExists') };
  const { error: re } = await sb.from('profiles').update({ role: input.role }).eq('id', su.user.id);
  if (re) return { error: t('err.not_allowed') };
  await sb.from('employee_profiles').upsert({ user_id: su.user.id, job_title: input.jobTitle.trim() || null, active: true });
  const { data: { user: me } } = await sb.auth.getUser();
  await sb.from('staff_credentials').upsert({ user_id: su.user.id, login_email: email, temp_password: password, created_by: me?.id ?? null });
  revalidatePath(`/${locale}/admin/employees`);
  return { email, password, id: su.user.id };
}

/** Staff card: edit an employee's details (name, phone, role, job title, hire date, active). Login e-mail stays as it is. */
export async function updateEmployee(_: { error?: string; ok?: string } | undefined, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const locale = (['fr', 'ar', 'en', 'de'].includes(String(fd.get('locale'))) ? String(fd.get('locale')) : 'fr') as Locale;
  const t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  const id = String(fd.get('user_id') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: t('common.error') };
  const name = String(fd.get('full_name') ?? '').trim().slice(0, 120);
  const role = String(fd.get('role') ?? '');
  if (!name) return { error: t('err.invalid_name') };
  const patch: Record<string, unknown> = { full_name: name, phone: String(fd.get('phone') ?? '').trim().slice(0, 40) || null };
  if (role && role !== 'customer') patch.role = role;
  const { error } = await sb.from('profiles').update(patch).eq('id', id);
  if (error) return { error: /rank|not_allowed|permission/i.test(error.message) ? t('err.not_allowed') : t('common.error') };
  const hired = String(fd.get('hired_on') ?? '');
  const { error: e2 } = await sb.from('employee_profiles').upsert({ user_id: id, job_title: String(fd.get('job_title') ?? '').trim().slice(0, 80) || null, active: fd.get('active') === 'on', hired_on: /^\d{4}-\d{2}-\d{2}$/.test(hired) ? hired : null });
  if (e2) return { error: t('common.error') };
  const at = String(fd.get('atelier') ?? '');
  const { error: e3 } = await sb.rpc('set_staff_atelier', { p_id: id, p_atelier: isAtelier(at) ? at : null });
  if (e3) return { error: t('common.error') };
  revalidatePath(`/${locale}/admin/employees`); revalidatePath(`/${locale}/admin/employees/${id}`);
  return { ok: t('common.saved') };
}

/** Sends the employee a "choose a new password" e-mail (Supabase Auth), e.g. when they forgot it. */
export async function sendStaffReset(locale: Locale, userId: string): Promise<{ error?: string; ok?: string }> {
  const t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  const { data: allowed } = await sb.rpc('has_permission', { p: 'employees.manage' });
  if (!allowed) return { error: t('err.not_allowed') };
  const { data: p } = await sb.from('profiles').select('email').eq('id', userId).maybeSingle();
  if (!p?.email) return { error: t('err.not_found') };
  const { error } = await sb.auth.resetPasswordForEmail(p.email, { redirectTo: `${SITE_URL}/auth/callback?next=/${locale}/reset-password` });
  return error ? { error: error.status === 429 ? t('shop.accountRateLimit') : t('common.error') } : { ok: t('staff.resetSent', { email: p.email }) };
}

/** Removes the stored first password (e.g. once it was handed over). */
export async function forgetTempPassword(locale: Locale, userId: string): Promise<{ ok?: string; error?: string }> {
  const t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  const { error } = await sb.from('staff_credentials').delete().eq('user_id', userId);
  revalidatePath(`/${locale}/admin/employees/${userId}`);
  return error ? { error: t('common.error') } : { ok: t('staff.forgotten') };
}
