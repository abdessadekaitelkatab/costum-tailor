'use client';
import { useActionState } from 'react';
import Link from 'next/link';
import { makeT, type Locale } from '@ct/shared';
import { forgotAction, resetAction, signInAction, signUpAction, type FormState } from '@/lib/actions/auth';

type Kind = 'signin' | 'signup' | 'forgot' | 'reset';
const ACTIONS = { signin: signInAction, signup: signUpAction, forgot: forgotAction, reset: resetAction };

export function AuthForm({ kind, locale, next }: { kind: Kind; locale: Locale; next?: string }) {
  const t = makeT(locale);
  const [state, action, pending] = useActionState<FormState, FormData>(ACTIONS[kind], undefined);
  const title = { signin: t('auth.signInTitle'), signup: t('auth.signUpTitle'), forgot: t('auth.resetTitle'), reset: t('auth.newPassword') }[kind];
  return (
    <div className="max-w-md mx-auto py-16 px-4">
      <h1 className="h-display text-4xl sm:text-5xl text-center">{title}</h1>
      <form action={action} className="mt-10 space-y-5">
        <input type="hidden" name="locale" value={locale} />
        {next && <input type="hidden" name="next" value={next} />}
        {kind === 'signup' && <>
          <div><label className="label" htmlFor="full_name">{t('auth.fullName')}</label><input id="full_name" name="full_name" required minLength={2} autoComplete="name" className="field" /></div>
          <div><label className="label" htmlFor="phone">{t('auth.phone')} · {t('common.optional')}</label><input id="phone" name="phone" type="tel" autoComplete="tel" className="field" dir="ltr" /></div>
        </>}
        {kind !== 'reset' && <div><label className="label" htmlFor="email">{t('auth.email')}</label><input id="email" name="email" type="email" required autoComplete="email" className="field" dir="ltr" /></div>}
        {kind !== 'forgot' && <div><label className="label" htmlFor="password">{kind === 'reset' ? t('auth.newPassword') : t('auth.password')}</label><input id="password" name="password" type="password" required minLength={kind === 'signin' ? 1 : 8} autoComplete={kind === 'signin' ? 'current-password' : 'new-password'} className="field" dir="ltr" />{kind !== 'signin' && <p className="text-xs text-stone mt-1">{t('auth.weak')}</p>}</div>}
        {kind === 'signup' && <>
          <label className="flex gap-3 text-sm items-start"><input type="checkbox" name="privacy_consent" required className="mt-1 accent-[#111]" /><span>{t('auth.privacy')} <Link href={`/${locale}/privacy`} className="underline">{t('footer.privacy')}</Link></span></label>
          <label className="flex gap-3 text-sm items-start"><input type="checkbox" name="marketing_consent" className="mt-1 accent-[#111]" /><span>{t('auth.marketing')}</span></label>
        </>}
        {state?.error && <p className="text-sm text-danger" role="alert">{state.error}</p>}
        {state?.ok && <p className="text-sm text-ok" role="status">{state.ok}</p>}
        <button className="btn btn-primary w-full" disabled={pending}>{pending ? t('common.loading') : { signin: t('auth.signIn'), signup: t('auth.signUp'), forgot: t('auth.resetSend'), reset: t('auth.updatePassword') }[kind]}</button>
      </form>
      <div className="mt-8 text-sm text-center space-y-2 text-stone">
        {kind === 'signin' && <><p><Link className="underline" href={`/${locale}/forgot-password`}>{t('auth.forgot')}</Link></p><p>{t('auth.noAccount')} <Link className="underline text-ink" href={`/${locale}/signup${next ? `?next=${encodeURIComponent(next)}` : ''}`}>{t('auth.signUp')}</Link></p></>}
        {kind === 'signup' && <p>{t('auth.haveAccount')} <Link className="underline text-ink" href={`/${locale}/login`}>{t('auth.signIn')}</Link></p>}
        {kind === 'reset' && state?.ok && <p><Link className="underline text-ink" href={`/${locale}/account`}>{t('nav.account')}</Link></p>}
      </div>
    </div>
  );
}
