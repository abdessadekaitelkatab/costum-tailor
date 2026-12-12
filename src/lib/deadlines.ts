import { DONE_STATUSES, WAITING_STATUSES, addDays, shopDay, type DueView } from '@ct/shared';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Filterable = { lt: any; lte: any; gte: any; eq: any; in: any; not: any };

/**
 * Narrow an orders query to a deadline view (Casablanca days):
 * late = deadline passed and not finished; today / week = to hand over (not delivered or cancelled);
 * ready = ready or handed to the courier, waiting for the client.
 */
export function withDueView<Q extends Filterable>(q: Q, view: DueView, today = shopDay()): Q {
  const open = `(${DONE_STATUSES.join(',')})`, notClosed = '(delivered,cancelled)';
  if (view === 'late') return q.lt('estimated_completion', today).not('status', 'in', open);
  if (view === 'today') return q.eq('estimated_completion', today).not('status', 'in', notClosed);
  if (view === 'week') return q.gte('estimated_completion', today).lte('estimated_completion', addDays(today, 6)).not('status', 'in', notClosed);
  return q.in('status', [...WAITING_STATUSES]);
}
