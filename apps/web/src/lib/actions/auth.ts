'use server';
import { redirect } from 'next/navigation';
import { signUpSchema, makeT, type Locale } from '@ct/shared';
import { supabaseServer } from '../supabase/server';
import { SITE_URL } from '../supabase/env';
import { sendRecoveryEmail } from '../supabase/recovery';

export type FormState = { error?: string; ok?: string } | undefined;
const loc = (fd: FormData): Locale => (['fr', 'ar', 'en', 'de'].includes(String(fd.get('locale'))) ? String(fd.get('locale')) : 'fr') as Locale;
const safeNext = (n: FormDataEntryValue | null, l: Locale) => { const s = String(n ?? ''); return s.startsWith('/') && !s.startsWith('//') ? s : `/${l}`; };

export async function signInAction(_: FormState, fd: FormData): Promise<FormState> {
  const l = loc(fd), t = makeT(l);
  const sb = await supabaseServer(); if (!sb) return { error: t('auth.backendMissing') };
  const { error } = await sb.auth.signInWithPassword({ email: String(fd.get('email') ?? '').trim(), password: String(fd.get('password') ?? '') });
  if (error) return { error: t('auth.invalid') };
  redirect(safeNext(fd.get('next'), l));
}

export async function signUpAction(_: FormState, fd: FormData): Promise<FormState> {
  const l = loc(fd), t = makeT(l);
  const sb = await supabaseServer(); if (!sb) return { error: t('auth.backendMissing') };
  const parsed = signUpSchema.safeParse({
    full_name: fd.get('full_name'), email: fd.get('email'), phone: fd.get('phone') ?? '', password: fd.get('password'),
    privacy_consent: fd.get('privacy_consent') === 'on', marketing_consent: fd.get('marketing_consent') === 'on',
  });
  if (!parsed.success) return { error: parsed.error.issues.some((i) => i.path[0] === 'password') ? t('auth.weak') : t('common.error') };
  const { full_name, email, phone, password, marketing_consent } = parsed.data;
  const { data, error } = await sb.auth.signUp({ email, password, options: {
    emailRedirectTo: `${SITE_URL}/auth/callback?next=/${l}/account`,
    data: { full_name, phone, locale: l, privacy_consent: true, marketing_consent: Boolean(marketing_consent) } } });
  if (error) return { error: error.message.includes('registered') ? t('auth.invalid') : t('common.error') };
  if (!data.session) return { ok: t('auth.checkEmail') };
  redirect(safeNext(fd.get('next'), l));
}

export async function forgotAction(_: FormState, fd: FormData): Promise<FormState> {
  const l = loc(fd), t = makeT(l);
  const sb = await supabaseServer(); if (!sb) return { error: t('auth.backendMissing') };
  const email = String(fd.get('email') ?? '').trim();
  if (email) await sendRecoveryEmail(email, l);
  return { ok: t('auth.resetSent') }; // same answer whether or not the account exists
}

export async function resetAction(_: FormState, fd: FormData): Promise<FormState> {
  const l = loc(fd), t = makeT(l);
  const sb = await supabaseServer(); if (!sb) return { error: t('auth.backendMissing') };
  const pw = String(fd.get('password') ?? '');
  if (pw.length < 8) return { error: t('auth.weak') };
  const { error } = await sb.auth.updateUser({ password: pw });
  if (!error) await sb.rpc('clear_own_temp_password'); // the stored first password (team accounts) is no longer valid
  return error ? { error: t('common.error') } : { ok: t('auth.passwordUpdated') };
}

export async function signOutAction(fd: FormData) {
  const sb = await supabaseServer();
  await sb?.auth.signOut();
  redirect(`/${loc(fd)}`);
}
