'use server';
import { randomInt } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { makeT, type Locale } from '@ct/shared';
import { supabaseServer } from '../supabase/server';
import { SITE_URL, SUPABASE_ANON_KEY, SUPABASE_URL } from '../supabase/env';
import { sendWhatsAppTemplate } from '../whatsapp';

export interface ClientAccountResult { error?: string; status?: 'created' | 'exists'; email?: string; password?: string; confirm?: boolean; waSent?: boolean }

const ALPHA = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
const tempPassword = () => Array.from({ length: 10 }, () => ALPHA[randomInt(ALPHA.length)]).join('');

/** Shop staff open an online account for the walk-in client of an order: email + temporary password, signed up through
 *  Supabase Auth with the public key (no secret key). The new account takes over the walk-in record (orders, measurements).
 *  The password is returned once, for the WhatsApp message, and is not stored by us. */
export async function createClientAccount(locale: Locale, orderId: string): Promise<ClientAccountResult> {
  const t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return { error: t('common.error') };
  const { data: allowed } = await sb.rpc('has_permission', { p: 'orders.manage' });
  if (!allowed) return { error: t('err.not_allowed') };
  const { data: o } = await sb.from('orders').select('customer:profiles!orders_customer_id_fkey(full_name,phone,email,is_walk_in,claim_code,locale)').eq('id', orderId).maybeSingle();
  const c = (Array.isArray(o?.customer) ? o?.customer[0] : o?.customer) as { full_name: string | null; phone: string | null; email: string | null; is_walk_in: boolean; claim_code: string | null; locale: string | null } | null;
  if (!c) return { error: t('common.error') };
  const email = (c.email ?? '').trim().toLowerCase();
  if (!email) return { error: t('shop.accountNeedsEmail') };
  if (!c.is_walk_in) return { status: 'exists', email };
  const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const password = tempPassword();
  const { data, error } = await anon.auth.signUp({ email, password, options: {
    emailRedirectTo: `${SITE_URL}/${c.locale ?? 'fr'}/account`,
    data: { full_name: c.full_name, phone: c.phone, locale: c.locale ?? 'fr', privacy_consent: true, claim_code: c.claim_code },
  } });
  if (error) return { error: /rate|limit/i.test(error.message) ? t('shop.accountRateLimit') : `${t('common.error')} (${error.message})` };
  // Supabase answers an already-registered email with a user that has no identities (it does not reveal the account)
  if (!data.user || (data.user.identities ?? []).length === 0) return { status: 'exists', email };
  if (data.session) await anon.auth.signOut();
  const wa = await sendWhatsAppTemplate(c.phone, 'ct_compte_client', [(c.full_name ?? '').split(' ')[0] || 'client', `${SITE_URL}/${c.locale ?? 'fr'}/login`, email, password]);
  return { status: 'created', email, password, confirm: !data.session, waSent: wa.sent };
}
