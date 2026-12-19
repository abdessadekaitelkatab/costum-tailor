'use server';
import { revalidatePath } from 'next/cache';
import { errorKey, isAtelier, isExpenseCategory, isMoneyMethod, makeT, type Locale, type TKey } from '@ct/shared';
import { supabaseServer } from '../supabase/server';

export type CashState = { error?: string; ok?: string } | undefined;
const L = (fd: FormData): Locale => (['fr', 'ar', 'en', 'de'].includes(String(fd.get('locale'))) ? String(fd.get('locale')) : 'fr') as Locale;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const fail = (t: ReturnType<typeof makeT>, m?: string) => { const k = errorKey(m); return { error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) }; };
const num = (x: string) => Number(x.replace(/\s/g, '').replace(',', '.'));

/** A shop expense (rent, supplies...) for one workshop; the optional receipt photo is already in private storage. */
export async function addExpense(_: CashState, fd: FormData): Promise<CashState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const atelier = s(fd, 'atelier'), category = s(fd, 'category'), method = s(fd, 'method'), amount = num(s(fd, 'amount'));
  const day = /^\d{4}-\d{2}-\d{2}$/.test(s(fd, 'spent_on')) ? s(fd, 'spent_on') : undefined;
  if (!isAtelier(atelier)) return fail(t, 'invalid_atelier');
  if (!isExpenseCategory(category) || !isMoneyMethod(method) || !s(fd, 'label')) return fail(t);
  if (!(amount > 0 && amount < 10_000_000)) return fail(t, 'invalid_amount');
  const { data: { user } } = await sb.auth.getUser();
  const receipt = s(fd, 'receipt_path');
  const { error } = await sb.from('expenses').insert({ atelier, category, method, amount: Math.round(amount * 100) / 100, label: s(fd, 'label').slice(0, 200),
    note: s(fd, 'note').slice(0, 1000) || null, ...(day ? { spent_on: day } : {}), receipt_path: user && receipt.startsWith(`${user.id}/expenses/`) ? receipt.slice(0, 300) : null });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/cash`);
  return { ok: t('caisse.added') };
}

export async function deleteExpense(fd: FormData): Promise<void> {
  const locale = L(fd), sb = await supabaseServer();
  if (!sb) return;
  await sb.from('expenses').delete().eq('id', s(fd, 'id'));
  revalidatePath(`/${locale}/admin/cash`);
}

/** Close the till of one workshop for one day with the cash counted; the expected amount is computed by the server. */
export async function closeCash(_: CashState, fd: FormData): Promise<CashState> {
  const locale = L(fd), t = makeT(locale), sb = await supabaseServer();
  if (!sb) return fail(t);
  const counted = num(s(fd, 'counted'));
  if (!(counted >= 0)) return fail(t, 'invalid_amount');
  const { error } = await sb.rpc('close_cash', { p_atelier: s(fd, 'atelier'), p_day: s(fd, 'day'), p_counted: counted, p_note: s(fd, 'note') || null });
  if (error) return fail(t, error.message);
  revalidatePath(`/${locale}/admin/cash`);
  return { ok: t('caisse.closed') };
}
