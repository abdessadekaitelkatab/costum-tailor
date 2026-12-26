'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

/** Keeps a server page current: re-fetches it every `seconds` while the tab is visible, and when the client comes back to it. */
export function LiveRefresh({ seconds = 20, label }: { seconds?: number; label: string }) {
  const router = useRouter();
  const [at, setAt] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') { router.refresh(); setAt(new Date()); } };
    const id = window.setInterval(tick, seconds * 1000);
    window.addEventListener('focus', tick); document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(id); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, [router, seconds]);
  return (
    <p className="inline-flex items-center gap-2 text-xs text-stone" aria-live="off">
      <span className="relative flex h-2 w-2"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#25D366] opacity-60" /><span className="relative inline-flex rounded-full h-2 w-2 bg-[#25D366]" /></span>
      {label}{at ? ` · ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
    </p>
  );
}
