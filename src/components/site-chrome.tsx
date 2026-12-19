'use client';
import { usePathname } from 'next/navigation';

/** The public header/footer are hidden inside the staff platform (and its offline screen), which has its own frame. */
export function SiteChrome({ children }: { children: React.ReactNode }) {
  const seg = (usePathname() ?? '').split('/')[2];
  if (seg === 'admin' || seg === 'workshop' || seg === 'offline') return null;
  return <>{children}</>;
}
