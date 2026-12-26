import type { Gender, MeasurementDefinition, Part, Unit } from './types';
export const CM_PER_INCH = 2.54;
export const toUnit = (cm: number, unit: Unit) => (unit === 'cm' ? cm : cm / CM_PER_INCH);
export const fromUnit = (v: number, unit: Unit) => (unit === 'cm' ? v : v * CM_PER_INCH);
export const roundHalf = (n: number) => Math.round(n * 2) / 2;
export function displayValue(cm: number | null | undefined, unit: Unit): string {
  if (cm == null || Number.isNaN(cm)) return '';
  const v = toUnit(cm, unit);
  return unit === 'cm' ? String(roundHalf(v)) : v.toFixed(1);
}
export type MeasurementCheck = 'empty' | 'invalid' | 'unusual' | 'ok';
/** Hard limits reject; the typical band only warns (never assume customer measurements are professional). */
export function checkMeasurement(def: Pick<MeasurementDefinition, 'min_cm' | 'max_cm' | 'typical_min_cm' | 'typical_max_cm'>, cm: number | null | undefined): MeasurementCheck {
  if (cm == null || Number.isNaN(cm)) return 'empty';
  if (cm < def.min_cm || cm > def.max_cm) return 'invalid';
  if ((def.typical_min_cm != null && cm < def.typical_min_cm) || (def.typical_max_cm != null && cm > def.typical_max_cm)) return 'unusual';
  return 'ok';
}
/** Definitions that apply to a garment (by gender + parts). Mirrors public.required_measurements(). */
export function definitionsFor(defs: MeasurementDefinition[], gender: Gender, parts?: Part[]): MeasurementDefinition[] {
  return defs
    .filter((d) => d.active && d.genders.includes(gender) && (!parts || d.parts.some((p) => parts.includes(p))))
    .sort((a, b) => a.sort - b.sort);
}
export function missingFor(defs: MeasurementDefinition[], gender: Gender, parts: Part[], values: Record<string, number | undefined>): string[] {
  return definitionsFor(defs, gender, parts).filter((d) => d.required !== false && values[d.code] == null).map((d) => d.code);
}
/** Parse "102,5" or "102.5" typed in either unit, returns centimetres or null. */
export function parseInput(raw: string, unit: Unit): number | null {
  const t = raw.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(fromUnit(n, unit) * 10) / 10 : null;
}

/** Two numbers for one measurement, as on the paper sheet: "80-77" (also "80/77", "80 77", "80–77"). */
export interface DualInput { a: number | null; b: number | null; bad: boolean }
export function parseDual(raw: string, unit: Unit): DualInput {
  const t = raw.trim();
  if (!t) return { a: null, b: null, bad: false };
  const parts = t.split(/\s*[-\/–—]\s*|\s+/);
  if (parts.length > 2 || !parts[0]) return { a: null, b: null, bad: true };
  const a = parseInput(parts[0], unit);
  const b = parts[1] ? parseInput(parts[1], unit) : null;   // "80-" while typing = just 80
  return { a, b, bad: a == null || (!!parts[1] && b == null) };
}
/** "80" or "80-77" in the chosen unit. */
export function displayDual(a: number | null | undefined, b: number | null | undefined, unit: Unit): string {
  const x = displayValue(a, unit);
  return x && b != null && !Number.isNaN(b) ? `${x}-${displayValue(b, unit)}` : x;
}

/** One measurement of an order snapshot: what was entered, and the tailor's correction if any (both may be "80-77"). */
export interface SnapshotNumbers { values_cm: Record<string, number>; values2_cm?: Record<string, number> | null; corrected_values_cm?: Record<string, number> | null; corrected_values2_cm?: Record<string, number | null> | null }
export function snapshotDual(s: SnapshotNumbers, code: string, unit: Unit): { orig: string; fixed: string | null } {
  const c = s.corrected_values_cm?.[code];
  return { orig: displayDual(s.values_cm[code], s.values2_cm?.[code], unit), fixed: c != null ? displayDual(c, s.corrected_values2_cm?.[code], unit) : null };
}

/** Paper-sheet grouping: LA VESTE (v_*) then LE PANTALON (p_*), anything else after. */
export type MeasureGroup = 'jacket' | 'trousers' | 'other';
export const MEASURE_GROUPS: MeasureGroup[] = ['jacket', 'trousers', 'other'];
export function measureGroup(code: string): MeasureGroup {
  return code.startsWith('v_') ? 'jacket' : code.startsWith('p_') ? 'trousers' : 'other';
}
/** Splits items into the paper-sheet groups (order kept, empty groups dropped). */
export function groupByMeasure<T>(items: T[], code: (x: T) => string): { group: MeasureGroup; items: T[] }[] {
  return MEASURE_GROUPS.map((g) => ({ group: g, items: items.filter((x) => measureGroup(code(x)) === g) })).filter((x) => x.items.length);
}
