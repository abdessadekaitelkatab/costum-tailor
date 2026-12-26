'use client';
import { useActionState } from 'react';
import { deleteCustomer, type AdminState } from '@/lib/actions/admin';

export function DeleteCustomer({ id, locale, label, confirm, pendingLabel }: { id: string; locale: string; label: string; confirm: string; pendingLabel: string }) {
  const [state, run, pending] = useActionState<AdminState, FormData>(deleteCustomer, undefined);
  if (state?.ok) return <span className="text-xs text-ok">{state.ok}</span>;
  return (
    <form action={run} onSubmit={(e) => { if (!window.confirm(confirm)) e.preventDefault(); }}>
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="customer_id" value={id} />
      <button className="text-xs text-danger underline disabled:opacity-50" disabled={pending}>{pending ? pendingLabel : label}</button>
      {state?.error && <p className="text-xs text-danger mt-1 max-w-[180px]" role="alert">{state.error}</p>}
    </form>
  );
}
