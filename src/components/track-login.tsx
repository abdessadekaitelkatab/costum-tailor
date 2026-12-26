'use client';
import { useActionState } from 'react';
import Link from 'next/link';
import { makeT, type Locale } from '@ct/shared';
import { signInAction, type FormState } from '@/lib/actions/auth';

/** Sign-in box on the order tracking page (QR code of the receipt): the client logs in and lands on this order in their space. */
export function TrackLogin({ locale, next, emailHint }: { locale: Locale; next: string; emailHint: string | null }) {
  const t = makeT(locale);
  const [state, action, pending] = useActionState<FormState, FormData>(signInAction, undefined);
  return (
    <form action={action} className="space-y-4 mt-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      {emailHint && <p className="text-sm">{t('track.emailHint')} <bdi dir="ltr" className="font-medium">{emailHint}</bdi></p>}
      <div><label className="label" htmlFor="tl-email">{t('auth.email')}</label><input id="tl-email" name="email" type="email" required autoComplete="email" className="field" dir="ltr" /></div>
      <div><label className="label" htmlFor="tl-pass">{t('auth.password')}</label><input id="tl-pass" name="password" type="password" required autoComplete="current-password" className="field" dir="ltr" /></div>
      {state?.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button className="btn btn-primary" disabled={pending}>{pending ? t('common.loading') : t('auth.signIn')}</button>
        <Link className="link-u text-sm" href={`/${locale}/forgot-password`}>{t('auth.forgot')}</Link>
      </div>
    </form>
  );
}
