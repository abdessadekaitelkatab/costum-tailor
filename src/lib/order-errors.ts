import { errorKey, lt, makeT, type Locale, type TKey } from '@ct/shared';
import type { Sb } from './supabase/server';

/** Order RPC error -> message for the counter. Missing measurements are named as on the paper sheet, not by their codes. */
export async function orderErrorMessage(sb: Sb, locale: Locale, message: string): Promise<string> {
  const t = makeT(locale);
  const m = /missing_measurements:\s*(.+)$/.exec(message);
  if (m) {
    const codes = m[1].split(',').map((x) => x.trim()).filter(Boolean);
    const { data: defs } = await sb.from('measurement_definitions').select('code,name').in('code', codes);
    const names = codes.map((c) => lt((defs ?? []).find((d) => d.code === c)?.name, locale) || c);
    return t('shop.missingMeasures', { n: names.length, list: names.join(', ') });
  }
  const k = errorKey(message);
  return t(`err.${k.key}` as TKey, { detail: k.detail ?? '' });
}
