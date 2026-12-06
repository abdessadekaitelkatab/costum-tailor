import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { Locale, Permission, RoleCode } from '@ct/shared';
import { supabaseServer } from './supabase/server';

export interface Viewer { id: string; email: string | null; full_name: string | null; role: RoleCode; locale: Locale; unit_pref: 'cm' | 'in'; permissions: Permission[]; isStaff: boolean }

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const sb = await supabaseServer();
  if (!sb) return null;
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data: p } = await sb.from('profiles').select('id,email,full_name,role,locale,unit_pref').eq('id', user.id).single();
  if (!p) return null;
  const { data: perms } = await sb.from('role_permissions').select('permission').eq('role', p.role);
  const { data: role } = await sb.from('roles').select('is_staff').eq('code', p.role).single();
  return { ...p, permissions: (perms ?? []).map((r) => r.permission as Permission), isStaff: Boolean(role?.is_staff) } as Viewer;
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
