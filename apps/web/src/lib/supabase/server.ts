import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { SUPABASE_ANON_KEY, SUPABASE_URL, isConfigured } from './env';

/** Server client acting as the signed-in user: every query goes through RLS. Returns null when not configured. */
export async function supabaseServer() {
  if (!isConfigured) return null;
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => { try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* called from a Server Component */ } },
    },
  });
}
export type Sb = NonNullable<Awaited<ReturnType<typeof supabaseServer>>>;
