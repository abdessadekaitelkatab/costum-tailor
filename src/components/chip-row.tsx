'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * A row of filter chips that always stays on ONE tidy line (person, 2026-12-17: "yt9ado b tari9a zouina, mayb9awch
 * haka random", phone and laptop). When the chips don't fit, the row slides sideways instead of wrapping; a soft fade
 * shows there is more, and the chosen chip is brought into view.
 */
export function ChipRow({ children, className = '', label }: { children: React.ReactNode; className?: string; label?: string }) {
  const ref = useRef<HTMLElement>(null);
  const [fade, setFade] = useState({ s: false, e: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth, x = Math.abs(el.scrollLeft);
      setFade((f) => { const n = { s: x > 2, e: max - x > 2 }; return n.s === f.s && n.e === f.e ? f : n; });
    };
    const on = el.querySelector<HTMLElement>('[aria-current]');
    if (on && el.scrollWidth > el.clientWidth) {
      const r = on.getBoundingClientRect(), b = el.getBoundingClientRect();
      if (r.left < b.left || r.right > b.right) el.scrollLeft += r.left - b.left - (b.width - r.width) / 2;
    }
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', update); ro.disconnect(); };
  }, []);
  return (
    <nav ref={ref} aria-label={label} className={`chip-row${fade.s ? ' fade-s' : ''}${fade.e ? ' fade-e' : ''} ${className}`}>
      {children}
    </nav>
  );
}
