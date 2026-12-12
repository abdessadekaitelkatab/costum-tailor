/** Price typed by staff for one piece: an amount with 2 decimals, or null when left empty (catalogue price). */
export function agreedPrice(x: unknown): number | null {
  const raw = String(x ?? '').trim().replace(/\s/g, '').replace(',', '.');
  const n = typeof x === 'number' ? x : Number(raw);
  return raw !== '' && Number.isFinite(n) && n >= 0 && n <= 1_000_000 ? Math.round(n * 100) / 100 : null;
}
