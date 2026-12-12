import { createClient } from '@supabase/supabase-js';
import { headers } from 'next/headers';
import type { Locale } from '@ct/shared';
import { SITE_URL, SUPABASE_ANON_KEY, SUPABASE_URL } from './env';

/** Address the "new password" link comes back to: the site the request came from (costumtailor.online or the
 *  Hostinger address), so the link works on whichever address the account uses. */
async function resetPage(locale: Locale) {
  const h = await headers();
  const host = (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0]!.trim();
  const proto = (h.get('x-forwarded-proto') ?? 'https').split(',')[0]!.trim();
  const base = /^[a-z0-9.-]+(:\d+)?$/i.test(host) && !/^(0\.0\.0\.0|localhost|127\.)/.test(host) ? `${proto}://${host}` : SITE_URL;
  return `${base}/${locale}/reset-password`;
}

/** Sends the "choose a new password" e-mail.
 *  Implicit flow on purpose: the link carries its own one-time session, so it works on any phone or computer
 *  (the PKCE flow only worked in the browser that asked for the link, otherwise the client landed on the site). */
export async function sendRecoveryEmail(email: string, locale: Locale) {
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return sb.auth.resetPasswordForEmail(email, { redirectTo: await resetPage(locale) });
}
