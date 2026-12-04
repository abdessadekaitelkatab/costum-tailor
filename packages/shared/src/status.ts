/** Customer-facing progress: the main path shown as a timeline (side states like alterations/cancelled are shown inline). */
export const MAIN_PATH = ['received','measurements_pending','measurements_approved','fabric_preparation','in_production','quality_control','fitting','ready','shipped','delivered'] as const;
export function progressIndex(status: string): number {
  if (status === 'alterations_required') return MAIN_PATH.indexOf('fitting');
  return MAIN_PATH.indexOf(status as (typeof MAIN_PATH)[number]);
}
export const PENDING = ['received','measurements_pending','measurements_approved'];
export const IN_PRODUCTION = ['fabric_preparation','in_production','quality_control','fitting','alterations_required'];
export const DONE = ['ready','shipped','delivered'];
