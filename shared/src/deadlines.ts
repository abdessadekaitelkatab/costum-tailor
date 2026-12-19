/** Shop calendar helpers: the shop works on Casablanca wall-clock days ("YYYY-MM-DD"). */
export const SHOP_TZ = 'Africa/Casablanca';
/** Reserved fabric reference for a fabric brought by the client (no supplement). */
export const CLIENT_FABRIC_SKU = 'TISSU-CLIENT';
/** Order steps after which the garment no longer counts as "late" in the workshop. */
export const DONE_STATUSES = ['ready', 'shipped', 'delivered', 'cancelled'] as const;
/** Ready (or handed to the courier) but not yet given to the client. */
export const WAITING_STATUSES = ['ready', 'shipped'] as const;
export const DUE_VIEWS = ['late', 'today', 'week', 'ready'] as const;
export type DueView = (typeof DUE_VIEWS)[number];
export const isDueView = (x: unknown): x is DueView => typeof x === 'string' && (DUE_VIEWS as readonly string[]).includes(x);

/** Casablanca calendar day of an instant, as "YYYY-MM-DD". */
export function shopDay(d: Date = new Date()): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: SHOP_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
/** "YYYY-MM-DD" plus n calendar days. */
export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}
/** Whole days from a to b ("YYYY-MM-DD"), b - a. */
export function daysBetween(a: string, b: string): number {
  const t = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y!, m! - 1, d!); };
  return Math.round((t(b) - t(a)) / 864e5);
}
/** Monday of the week that holds the day. */
export function weekStart(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const wd = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay(); // 0 = Sunday
  return addDays(ymd, -((wd + 6) % 7));
}
/** UTC instant where a Casablanca day starts (handles the +00/+01 offsets). */
export function shopDayStartIso(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y!, m! - 1, d!);
  // offset of Casablanca at that moment, in minutes
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: SHOP_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const local = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return new Date(guess - (local - guess)).toISOString();
}
