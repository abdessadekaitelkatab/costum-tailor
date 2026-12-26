'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { makeT, type Locale } from '@ct/shared';
import { supabaseBrowser } from '@/lib/supabase/client';
import { AuthForm } from './auth-form';

/** "New password" page. The e-mail link brings a one-time session in the address (#access_token=…, type=recovery):
 *  it is stored as the normal sign-in cookies, then the form can change the password. */
export function ResetPassword({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const [state, setState] = useState<'checking' | 'ready' | 'invalid'>('checking');
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const code = new URLSearchParams(window.location.search).get('code');
    const clean = () => window.history.replaceState(null, '', window.location.pathname);
    const sb = supabaseBrowser();
    if (!sb) { setState('invalid'); return; }
    (async () => {
      const at = hash.get('access_token'), rt = hash.get('refresh_token');
      if (at && rt) {
        const { error } = await sb.auth.setSession({ access_token: at, refresh_token: rt });
        clean(); setState(error ? 'invalid' : 'ready'); return;
      }
      if (hash.get('error') || hash.get('error_code')) { clean(); setState('invalid'); return; }
      if (code) { await sb.auth.exchangeCodeForSession(code).catch(() => null); clean(); } // links sent before this change
      const { data } = await sb.auth.getUser();
      setState(data.user ? 'ready' : 'invalid');
    })();
  }, []);

  if (state === 'ready') return <AuthForm kind="reset" locale={locale} />;
  return (
    <div className="max-w-md mx-auto py-16 px-4 text-center">
      <h1 className="h-display text-4xl sm:text-5xl">{t('auth.newPassword')}</h1>
      {state === 'checking'
        ? <p className="mt-10 text-stone" role="status">{t('auth.checkingLink')}</p>
        : <>
            <p className="mt-10 text-sm text-danger" role="alert">{t('auth.linkInvalid')}</p>
            <Link href={`/${locale}/forgot-password`} className="btn btn-primary w-full mt-6">{t('auth.newLink')}</Link>
          </>}
    </div>
  );
}
