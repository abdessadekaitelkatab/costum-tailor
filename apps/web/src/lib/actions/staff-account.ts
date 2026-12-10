'use server';
import { randomInt } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { makeT, type Locale } from '@ct/shared';
import { supabaseServer } from '../supabase/server';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../supabase/env';

export interface StaffAccountResult { error?: string; email?: string; password?: string }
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
  revalidatePath(`/${locale}/admin/employees`);
  return { email, password };
}
