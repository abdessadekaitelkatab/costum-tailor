import type { LText, Locale } from './types';
/** Pick the text for a locale with sensible fallbacks (fr -> en -> any; German readers get English before French). */
export function lt(v: LText | null | undefined, locale: Locale): string {
  if (!v) return '';
  return v[locale] ?? (locale === 'de' ? v.en ?? v.fr : v.fr ?? v.en) ?? Object.values(v).find(Boolean) ?? '';
}
export const isRTL = (l: Locale) => l === 'ar';
export const dir = (l: Locale): 'rtl' | 'ltr' => (l === 'ar' ? 'rtl' : 'ltr');
export const intlLocale = (l: Locale) => (l === 'ar' ? 'ar-MA' : l === 'fr' ? 'fr-MA' : l === 'de' ? 'de-DE' : 'en-GB');

/** Money in MAD by default. Western digits everywhere (usual in Morocco). */
export function formatMoney(amount: number | string | null | undefined, locale: Locale, currency = 'MAD'): string {
  const n = Number(amount ?? 0);
  const num = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: n % 1 === 0 ? 0 : 2, minimumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n);
  if (currency === 'MAD') return locale === 'ar' ? `${num} درهم` : `${num} DH`;
  return new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency }).format(n);
}
export function formatDate(d: string | Date | null | undefined, locale: Locale, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  if (!d) return '';
  const date = typeof d === 'string' ? (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T12:00:00') : new Date(d)) : d;
  return new Intl.DateTimeFormat(intlLocale(locale), { ...opts, numberingSystem: 'latn' }).format(date);
}
