'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { errorKey, makeT, type Locale, type TKey } from '@ct/shared';
import { supabaseServer } from '../supabase/server';

export type AccessState = { error?: string; ok?: string } | undefined;
const L = (fd: FormData): Locale => (['fr', 'ar', 'en', 'de'].includes(String(fd.get('locale'))) ? String(fd.get('locale')) : 'fr') as Locale;
const fail = (t: ReturnType<typeof makeT>, m?: string) => { const k = errorKey(m); return { error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) }; };

/** Replaces the permissions of one role (super admin only, checked again by set_role_permissions). */
export async function setRolePermissions(_: AccessState, fd: FormData): Promise<AccessState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const perms = fd.getAll('perms').map(String).filter((x) => /^[a-z_]+\.[a-z_]+$/.test(x)).slice(0, 50);
  const { error } = await sb.rpc('set_role_permissions', { p_role: String(fd.get('role') ?? ''), p_perms: perms });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/roles`);
  return { ok: t('roles.saved') };
}

/** First sign-in of a team account: the temporary password is replaced, then the person goes to their space. */
export async function firstPassword(_: AccessState, fd: FormData): Promise<AccessState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const pw = String(fd.get('password') ?? ''), pw2 = String(fd.get('confirm') ?? '');
  if (pw.length < 8) return { error: t('auth.weak') };
  if (pw !== pw2) return { error: t('pw.mismatch') };
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) return { error: t('common.error') };
  await sb.rpc('clear_own_temp_password');
  const next = String(fd.get('next') ?? '');
  redirect(/^\/(fr|ar|en|de)\/(admin|workshop)$/.test(next) ? next : `/${locale}/admin`);
}
