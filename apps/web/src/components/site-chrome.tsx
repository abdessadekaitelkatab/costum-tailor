'use client';
import { usePathname } from 'next/navigation';

/** The public header/footer are hidden inside the staff platform, which has its own frame. */
export function SiteChrome({ children }: { children: React.ReactNode }) {
  const seg = (usePathname() ?? '').split('/')[2];
  if (seg === 'admin' || seg === 'workshop') return null;
  return <>{children}</>;
}
