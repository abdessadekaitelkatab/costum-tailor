'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface NavItem { href: string; label: string; badge?: number; accent?: boolean; exact?: boolean }

/** Dark luxe panel: on desktop a sticky sidebar, on phones a row of swipeable chips. Active page marked in gold. */
export function SideNav({ eyebrow, title, items, footer }: { eyebrow: string; title?: string; items: NavItem[]; footer?: React.ReactNode }) {
  const path = usePathname();
  const active = (i: NavItem) => (i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`));
  return (
    <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <div className="lux-panel">
        <p className="eyebrow !text-gold">{eyebrow}</p>
        {title && <p className="font-serif text-xl lg:text-2xl mt-1 text-ivory break-words">{title}</p>}
        <span className="hidden lg:block gold-rule mt-4" aria-hidden />
        <nav className="mt-3 lg:mt-4 flex lg:flex-col gap-1.5 lg:gap-0.5 overflow-x-auto -mx-1 px-1 pb-1 snap-x text-sm">
          {items.map((i) => (
            <Link key={i.href} href={i.href} aria-current={active(i) ? 'page' : undefined}
              className={`lux-nav snap-start ${active(i) ? 'is-active' : ''} ${i.accent ? '!text-gold' : ''}`}>
              <span>{i.label}</span>
              {(i.badge ?? 0) > 0 && <span className="ms-2 inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-gold text-ink text-[11px] font-medium">{i.badge}</span>}
            </Link>
          ))}
        </nav>
        {footer && <div className="mt-3 lg:mt-6">{footer}</div>}
      </div>
    </aside>
  );
}
