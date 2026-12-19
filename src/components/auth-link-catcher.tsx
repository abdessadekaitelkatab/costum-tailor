'use client';
import { useEffect } from 'react';

/** If Supabase sends a password link back to another page of the site (e.g. the home page, when the address is
 *  not in its allow-list), forward it, with its one-time session, to the "new password" page. */
export function AuthLinkCatcher({ locale }: { locale: string }) {
  useEffect(() => {
    const { hash, pathname } = window.location;
    if (!hash || pathname.endsWith('/reset-password')) return;
    const p = new URLSearchParams(hash.slice(1));
    if (p.get('type') === 'recovery' || p.get('error_code') === 'otp_expired') window.location.replace(`/${locale}/reset-password${hash}`);
  }, [locale]);
  return null;
}
