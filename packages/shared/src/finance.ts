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
