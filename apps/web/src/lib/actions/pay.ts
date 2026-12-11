'use server';
import { revalidatePath } from 'next/cache';
import { errorKey, isAtelier, isMoneyMethod, makeT, type Locale, type TKey } from '@ct/shared';
import { supabaseServer } from '../supabase/server';

export type PayState = { error?: string; ok?: string } | undefined;
const L = (fd: FormData): Locale => (['fr', 'ar', 'en', 'de'].includes(String(fd.get('locale'))) ? String(fd.get('locale')) : 'fr') as Locale;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const num = (x: string) => Number(x.replace(/\s/g, '').replace(',', '.'));
const fail = (t: ReturnType<typeof makeT>, m?: string) => { const k = errorKey(m); return { error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) }; };
const PIECES = ['jacket', 'trousers', 'waistcoat', 'shirt'] as const;

export async function saveRates(_: PayState, fd: FormData): Promise<PayState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  for (const p of PIECES) {
    const machine = num(s(fd, `${p}_machine`) || '0'), handmade = num(s(fd, `${p}_handmade`) || '0');
    if (!(machine >= 0 && handmade >= 0 && machine < 1e6 && handmade < 1e6)) return fail(t, 'invalid_amount');
    const { error } = await sb.from('tailor_rates').update({ machine, handmade }).eq('piece', p);
    if (error) return fail(t, error.message);
  }
  const pct = num(s(fd, 'retouche_percent') || '0');
  if (!(pct >= 0 && pct <= 100)) return fail(t, 'invalid_amount');
  const { error } = await sb.from('settings').upsert({ key: 'retouche_tailor_percent', value: { percent: pct }, is_public: false });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/tailors`);
  return { ok: t('paie.saved') };
}

export async function assignPieces(_: PayState, fd: FormData): Promise<PayState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const pieces = fd.getAll('pieces').map(String).filter((x) => ['jacket', 'trousers', 'waistcoat', 'shirt', 'retouche'].includes(x));
  const all = pieces.length === 0;
  const { error } = await sb.rpc('assign_pieces', { p_order: s(fd, 'order_id'), p_tailor: s(fd, 'tailor'), p_pieces: all ? null : pieces, p_due: s(fd, 'due') || null });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/orders/${s(fd, 'order_id')}`);
  return { ok: t('common.saved') };
}

export async function giveAdvance(_: PayState, fd: FormData): Promise<PayState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const amount = num(s(fd, 'amount')), atelier = s(fd, 'atelier'), method = s(fd, 'method');
  if (!isAtelier(atelier)) return fail(t, 'invalid_atelier');
  if (!(amount > 0) || !isMoneyMethod(method)) return fail(t, 'invalid_amount');
  const { error } = await sb.rpc('give_tailor_advance', { p_tailor: s(fd, 'tailor'), p_amount: amount, p_atelier: atelier, p_method: method, p_note: s(fd, 'note') || null });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/tailors`, 'layout');
  return { ok: t('paie.advanceGiven') };
}

export async function payTailor(_: PayState, fd: FormData): Promise<PayState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const atelier = s(fd, 'atelier'), method = s(fd, 'method');
  if (!isAtelier(atelier)) return fail(t, 'invalid_atelier');
  if (!isMoneyMethod(method)) return fail(t, 'invalid_amount');
  const { error } = await sb.rpc('pay_tailor', { p_tailor: s(fd, 'tailor'), p_upto: s(fd, 'upto'), p_atelier: atelier, p_method: method, p_note: s(fd, 'note') || null });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/tailors`, 'layout');
  return { ok: t('paie.paid') };
}
