/** Client loyalty, from their orders (cancelled ones excluded). */
export const LOYALTY_TIERS = ['new', 'regular', 'vip'] as const;
export type LoyaltyTier = (typeof LOYALTY_TIERS)[number];
export function loyaltyTier(orders: number, spent: number): LoyaltyTier {
  if (orders >= 5 || spent >= 30000) return 'vip';
  if (orders >= 2) return 'regular';
  return 'new';
}
export const isLoyaltyTier = (x: unknown): x is LoyaltyTier => (LOYALTY_TIERS as readonly unknown[]).includes(x);
/** Days until the next birthday (0 = today), from a YYYY-MM-DD birth date and today's shop day. */
export function daysToBirthday(birthday: string, today: string): number {
  const [, bm, bd] = birthday.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const t0 = Date.UTC(ty, tm - 1, td);
  let next = Date.UTC(ty, bm - 1, bd);
  if (next < t0) next = Date.UTC(ty + 1, bm - 1, bd);
  return Math.round((next - t0) / 864e5);
}
