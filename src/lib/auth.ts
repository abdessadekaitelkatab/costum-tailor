import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { Locale, Permission, RoleCode } from '@ct/shared';
import { supabaseServer } from './supabase/server';

export interface Viewer { id: string; email: string | null; full_name: string | null; role: RoleCode; locale: Locale; unit_pref: 'cm' | 'in'; permissions: Permission[]; isStaff: boolean }

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const sb = await supabaseServer();
  if (!sb) return null;
  // getClaims checks the signed session token locally (no call to the auth server on every page, unlike getUser)
  const { data: auth } = await sb.auth.getClaims();
  const uid = auth?.claims?.sub;
  if (!uid) return null;
  // profile, role and permissions in one request
  const { data } = await sb.from('profiles')
    .select('id,email,full_name,role,locale,unit_pref, role_info:roles!profiles_role_fkey(is_staff, perms:role_permissions(permission))')
    .eq('id', uid).single();
  if (!data) return null;
  const { role_info, ...p } = data as unknown as Omit<Viewer, 'permissions' | 'isStaff'> & { role_info: { is_staff: boolean; perms: { permission: string }[] } | null };
  return { ...p, permissions: (role_info?.perms ?? []).map((r) => r.permission as Permission), isStaff: Boolean(role_info?.is_staff) } as Viewer;
});

export async function requireViewer(locale: Locale, next?: string) {
  const v = await getViewer();
  if (!v) redirect(`/${locale}/login${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  return v;
}
export const can = (v: Viewer | null, p: Permission) => Boolean(v?.permissions.includes(p));
export async function requirePermission(locale: Locale, p: Permission | Permission[], next?: string) {
  const v = await requireViewer(locale, next);
  const list = Array.isArray(p) ? p : [p];
  if (!list.some((x) => can(v, x))) redirect(`/${locale}/account?denied=1`);
  return v;
}
