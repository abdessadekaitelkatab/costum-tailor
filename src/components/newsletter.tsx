'use client';
import { useState } from 'react';
import type { Locale } from '@ct/shared';
import { makeT } from '@ct/shared';
import { supabaseBrowser } from '@/lib/supabase/client';

export function Newsletter({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'ok' | 'dup' | 'err' | 'off'>('idle');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const sb = supabaseBrowser();
    if (!sb) return setState('off');
    setState('busy');
    const { error } = await sb.from('newsletter_subscribers').insert({ email: email.trim().toLowerCase(), locale });
    setState(!error ? 'ok' : error.code === '23505' ? 'dup' : 'err');
  }
  if (state === 'ok') return <p className="text-gold" role="status">{t('home.newsletterOk')}</p>;
  return (
    <form onSubmit={submit} className="max-w-xl">
      <div className="flex flex-col sm:flex-row gap-3">
        <label className="sr-only" htmlFor="nl">{t('home.newsletterPlaceholder')}</label>
        <input id="nl" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('home.newsletterPlaceholder')} className="field bg-transparent text-ivory border-white/30 placeholder:text-ivory/50 focus:border-gold" />
        <button className="btn btn-gold" disabled={!consent || state === 'busy'}>{t('home.newsletterCta')}</button>
      </div>
      <label className="mt-3 flex gap-2 text-xs text-ivory/70 items-start"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[#B69A70]" />{t('home.newsletterConsent')}</label>
      {state === 'dup' && <p className="mt-2 text-sm text-gold">{t('home.newsletterDup')}</p>}
      {state === 'err' && <p className="mt-2 text-sm text-red-300">{t('common.error')}</p>}
      {state === 'off' && <p className="mt-2 text-sm text-gold">{t('common.notConfigured')}</p>}
    </form>
  );
}
