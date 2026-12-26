'use client';
import { useActionState } from 'react';
import { advanceOrderTo, type AdminState } from '@/lib/actions/admin';

/** Button on a timeline step: moves the order up to this step. */
export function StepButton({ orderId, to, area, locale, label, pendingLabel, primary }: { orderId: string; to: string; area: string; locale: string; label: string; pendingLabel: string; primary?: boolean }) {
  const [state, run, pending] = useActionState<AdminState, FormData>(advanceOrderTo, undefined);
  return (
    <form action={run} className="mt-1.5">
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="order_id" value={orderId} /><input type="hidden" name="to" value={to} /><input type="hidden" name="area" value={area} />
      <button className={primary ? 'btn btn-primary btn-sm' : 'text-xs link-u text-stone hover:text-ink'} disabled={pending}>{pending ? pendingLabel : label}</button>
      {state?.error && <p className="text-xs text-danger mt-1" role="alert">{state.error}</p>}
    </form>
  );
}
