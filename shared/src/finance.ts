/** Expense categories and how money moves at the counter (cash desk, Lot 3). */
export const EXPENSE_CATEGORIES = ['rent', 'salaries', 'fabric', 'supplies', 'utilities', 'transport', 'marketing', 'equipment', 'taxes', 'other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const isExpenseCategory = (x: unknown): x is ExpenseCategory => typeof x === 'string' && (EXPENSE_CATEGORIES as readonly string[]).includes(x);
/** Ways money is paid out (and buckets of the cash desk). */
export const MONEY_METHODS = ['cash', 'card_terminal', 'bank_transfer', 'cheque'] as const;
export type MoneyMethod = (typeof MONEY_METHODS)[number];
export const isMoneyMethod = (x: unknown): x is MoneyMethod => typeof x === 'string' && (MONEY_METHODS as readonly string[]).includes(x);
/** Payment methods counted as cash in the till. */
export const CASH_LIKE = ['cash', 'in_store', 'cash_on_delivery'] as const;

/** Currencies a client can pay in. Prices and totals are always in MAD. */
export const PAY_CURRENCIES = ['MAD', 'EUR', 'USD'] as const;
export type PayCurrency = (typeof PAY_CURRENCIES)[number];
export type ForeignCurrency = Exclude<PayCurrency, 'MAD'>;
export const isForeignCurrency = (x: unknown): x is ForeignCurrency => x === 'EUR' || x === 'USD';
/** Usual rate of each foreign currency in MAD (Réglages); only pre-fills the rate of a payment. */
export type FxRates = Partial<Record<ForeignCurrency, number | null>>;
/** What is typed in an amount field: "1 250,50" -> 1250.5; empty or unreadable -> 0. */
export const typedAmount = (x: string) => { const n = Number(x.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
export const validRate = (r: number) => r >= 1 && r <= 100;
/** MAD value of an amount received; `room` is the most it can be worth. Same rounding as foreign_to_mad in the database:
 *  less than one euro/dollar over the balance is the balance. */
export function toMad(amount: number, currency: PayCurrency, rate: number, room?: number): number {
  if (currency === 'MAD') return amount;
  const v = Math.round(amount * rate * 100) / 100;
  return room !== undefined && room > 0 && v > room && v - room < rate ? room : v;
}
/** "200 €", "1 250,50 $": the amount as the client gave it. */
export function formatForeign(amount: number | string, currency: string): string {
  const n = Number(amount), d = n % 1 === 0 ? 0 : 2;
  return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n)} ${currency === 'EUR' ? '€' : currency === 'USD' ? '$' : currency}`;
}
