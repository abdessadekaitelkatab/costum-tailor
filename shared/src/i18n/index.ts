import { fr, type Dict } from './fr';
import { en } from './en';
import { ar } from './ar';
import { de } from './de';
import type { Locale } from '../types';
export type { Dict };
export const dictionaries: Record<Locale, Dict> = { fr, en, ar, de };

type Path<T, P extends string = ''> = T extends string ? P : T extends readonly unknown[] ? P : { [K in keyof T & string]: Path<T[K], P extends '' ? K : `${P}.${K}`> }[keyof T & string];
export type TKey = Path<Dict>;

/** Translator: t('home.heroTitle'), with {var} interpolation. */
export function makeT(locale: Locale) {
  const d = dictionaries[locale];
  return function t(key: TKey, vars?: Record<string, string | number>): string {
    let v: unknown = d;
    for (const k of key.split('.')) v = (v as Record<string, unknown>)?.[k];
    let s = typeof v === 'string' ? v : key;
    if (vars) for (const [k, val] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(val));
    return s;
  };
}
export type T = ReturnType<typeof makeT>;
