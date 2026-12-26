'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Form from 'next/form';
import { usePathname } from 'next/navigation';

/* ---------- Toasts: call toast('Saved') from any client component; <Toaster/> lives in the staff shell. ---------- */
type Tone = 'ok' | 'error' | 'info';
interface ToastMsg { id: number; text: string; tone: Tone }
export function toast(text: string, tone: Tone = 'ok') {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('ct-toast', { detail: { text, tone } }));
}
export function Toaster() {
  const [items, setItems] = useState<ToastMsg[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ text: string; tone: Tone }>).detail;
      const id = Date.now() + Math.random();
      setItems((x) => [...x.slice(-2), { id, ...d }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4800);
    };
    window.addEventListener('ct-toast', on);
    return () => window.removeEventListener('ct-toast', on);
  }, []);
  return (
    <div className="fixed z-[70] bottom-5 inset-x-4 sm:inset-x-auto sm:end-6 flex flex-col gap-2 items-stretch sm:items-end pointer-events-none" aria-live="polite">
      {items.map((i) => (
        <div key={i.id} role="status" className="pointer-events-auto flex items-center gap-3 bg-ink text-ivory rounded-[10px] ps-4 pe-5 py-3 text-sm shadow-[0_20px_40px_-20px_rgb(0_0_0/.7)] border border-white/10" style={{ animation: 'toast-in .35s cubic-bezier(.2,.7,.2,1) both' }}>
          <span className={`inline-flex w-6 h-6 rounded-full items-center justify-center text-[11px] ${i.tone === 'error' ? 'bg-danger' : i.tone === 'info' ? 'bg-white/15' : 'bg-gold text-ink'}`} aria-hidden>{i.tone === 'error' ? '!' : i.tone === 'info' ? 'i' : '✓'}</span>
          <span>{i.text}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- Confirmation dialog (replaces window.confirm) ---------- */
export function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel, danger, onConfirm, onCancel }: {
  open: boolean; title: string; body?: string; confirmLabel: string; cancelLabel: string; danger?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onCancel(); }} onClick={(e) => { if (e.target === ref.current) onCancel(); }}
      className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-[14px] p-0 bg-[#FFFEFC] text-ink shadow-[0_40px_80px_-30px_rgb(0_0_0/.6)] backdrop:bg-ink/55 backdrop:backdrop-blur-[3px]">
      <div className="p-7">
        <span className={`inline-flex w-11 h-11 rounded-full items-center justify-center ${danger ? 'bg-danger/10 text-danger' : 'bg-ink text-gold-soft'}`} aria-hidden>
          {danger ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
            : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 8v5M12 16.5v.5M12 3l9.5 17h-19z" /></svg>}
        </span>
        <h2 className="font-serif text-[1.7rem] leading-tight mt-4">{title}</h2>
        {body && <p className="text-sm text-stone mt-2">{body}</p>}
        <div className="flex flex-wrap justify-end gap-2 mt-7">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{cancelLabel}</button>
          <button type="button" autoFocus className={`btn btn-sm ${danger ? 'bg-danger border border-danger text-ivory hover:brightness-110' : 'btn-primary'}`} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}

/** Promise-style confirm: const [ask, dialog] = useConfirm(); if (await ask({...})) ... ; render {dialog}. */
export function useConfirm(labels: { confirm: string; cancel: string }) {
  const [state, setState] = useState<{ title: string; body?: string; danger?: boolean; confirm?: string; resolve: (v: boolean) => void } | null>(null);
  const ask = useCallback((o: { title: string; body?: string; danger?: boolean; confirm?: string }) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => { state?.resolve(v); setState(null); };
  const dialog = <ConfirmDialog open={!!state} title={state?.title ?? ''} body={state?.body} danger={state?.danger} confirmLabel={state?.confirm ?? labels.confirm} cancelLabel={labels.cancel} onConfirm={() => close(true)} onCancel={() => close(false)} />;
  return [ask, dialog] as const;
}

/* ---------- Bulk selection bar shared by the clients and orders lists ---------- */
export function BulkBar({ count, label, children, onClear, clearLabel }: { count: number; label: string; children: React.ReactNode; onClear: () => void; clearLabel: string }) {
  if (!count) return null;
  return (
    <div className="sticky top-[72px] z-20 bg-ink text-ivory flex flex-wrap items-center gap-3 rounded-[10px] px-4 py-2.5 mb-3 text-sm shadow-[0_18px_36px_-22px_rgb(0_0_0/.8)]" style={{ animation: 'toast-in .25s ease both' }}>
      <span className="inline-flex items-center gap-2"><span className="inline-flex min-w-6 h-6 px-1.5 rounded-full bg-gold text-ink text-xs font-semibold items-center justify-center">{count}</span>{label}</span>
      {children}
      <button type="button" onClick={onClear} className="ms-auto text-xs underline underline-offset-4 text-ivory/70 hover:text-ivory">{clearLabel}</button>
    </div>
  );
}

export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = rows.map((l) => l.map(esc).join(';')).join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** GET form (filters, search, dates) that moves to the new results without reloading the whole page. */
export function NavForm({ children, className, autoSelect }: { children: React.ReactNode; className?: string; autoSelect?: boolean }) {
  const path = usePathname();
  return (
    <Form action={path} scroll={false} className={className}
      onChange={autoSelect ? (e) => { if ((e.target as HTMLElement).tagName === 'SELECT') (e.currentTarget as HTMLFormElement).requestSubmit(); } : undefined}>
      {children}
    </Form>
  );
}

/** GET filter form: a change in any <select> applies the filters at once (the search field applies on Enter). */
export function FilterForm({ children, className }: { children: React.ReactNode; className?: string }) {
  return <NavForm className={className} autoSelect>{children}</NavForm>;
}
