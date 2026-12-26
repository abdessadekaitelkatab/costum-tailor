import { LOCALES, makeT, type Locale } from '@ct/shared';
import { notFound } from 'next/navigation';
export function asLocale(v: string): Locale {
  if (!(LOCALES as string[]).includes(v)) notFound();
  return v as Locale;
}
/** Resolve params.locale and return the translator. */
export async function i18n(params: Promise<{ locale: string }>) {
  const { locale: raw } = await params;
  const locale = asLocale(raw);
  return { locale, t: makeT(locale) };
}
