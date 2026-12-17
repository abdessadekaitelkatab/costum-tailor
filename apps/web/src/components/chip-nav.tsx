'use client';
import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChipRow } from './chip-row';

export interface ChipItem { key: string; href: string; label: React.ReactNode; on: boolean }
const STYLES = {
  light: { base: 'rounded-full border px-3 sm:px-3.5 py-1.5 text-[13px] sm:text-sm transition', on: 'bg-ink text-ivory border-ink', off: 'bg-white border-line hover:border-gold' },
  chip: { base: 'chip', on: 'is-on', off: '' },
  seg: { base: 'px-4 py-1.5 rounded-full transition', on: 'bg-ink text-ivory', off: 'hover:text-gold-dark' },
  dark: { base: 'px-2.5 sm:px-3 py-1.5 rounded-full whitespace-nowrap transition', on: 'bg-gold text-ink', off: 'text-ivory/75 hover:text-ivory' },
} as const;

/** Filter chips (workshop, period...): the chosen chip lights up on the click itself, the page follows without
 *  jumping to the top. Plain links underneath, so open-in-new-tab keeps working. */
export function ChipNav({ items, variant = 'light', className, label, before, row = false }: { items: ChipItem[]; variant?: keyof typeof STYLES; className?: string; label?: string; before?: React.ReactNode; row?: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const serverKey = items.find((i) => i.on)?.key ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => { setPicked(null); }, [serverKey]);
  const active = picked ?? serverKey;
  const st = STYLES[variant];
  const chips = (
    <>
      {before}
      {items.map((i) => (
        <Link key={i.key} href={i.href} scroll={false} data-nav-chip aria-current={active === i.key ? 'true' : undefined}
          className={`${st.base} ${active === i.key ? st.on : st.off} ${picked === i.key ? 'cursor-wait' : ''}`}
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            if (i.key === active && picked === null) return;
            setPicked(i.key);
            start(() => router.push(i.href, { scroll: false }));
          }}>
          {i.label}
        </Link>
      ))}
    </>
  );
  // no layout given: one tidy line that slides sideways when it doesn't fit
  return className === undefined || row ? <ChipRow className={className ?? ''} label={label}>{chips}</ChipRow> : <nav className={className} aria-label={label}>{chips}</nav>;
}
