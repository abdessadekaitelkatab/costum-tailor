'use client';
import { useActionState } from 'react';
import type { ActState } from '@/lib/actions/account';

/** Small wrapper: a form bound to a server action, showing its error / success message. */
export function ActionForm({ action, children, className, submit, pendingLabel, resetOnOk }: {
  action: (s: ActState, fd: FormData) => Promise<ActState>; children: React.ReactNode; className?: string; submit: string; pendingLabel: string; resetOnOk?: boolean;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className={className} key={resetOnOk && state?.ok ? state.ok + Date.now() : undefined}>
      {children}
      {state?.error && <p className="text-sm text-danger mt-3" role="alert">{state.error}</p>}
      {state?.ok && <p className="text-sm text-ok mt-3" role="status">{state.ok}</p>}
      <button className="btn btn-primary mt-5" disabled={pending}>{pending ? pendingLabel : submit}</button>
    </form>
  );
}
export function ConfirmButton({ label, confirm, className }: { label: string; confirm: string; className?: string }) {
  return <button className={className ?? 'text-sm text-danger underline'} onClick={(e) => { if (!window.confirm(confirm)) e.preventDefault(); }}>{label}</button>;
}
