import { formatMoney, makeT, type Locale } from '@ct/shared';
import { supabaseServer } from '@/lib/supabase/server';

/** For a tailor on the workshop board: finished pieces not yet paid (nothing shown when there are none). */
export async function MyEarnings({ locale, userId }: { locale: Locale; userId: string }) {
  const t = makeT(locale);
  const sb = await supabaseServer();
  if (!sb) return null;
  const [{ data: earn }, { data: adv }] = await Promise.all([
    sb.from('tailor_earnings').select('amount,lines').eq('tailor_id', userId).is('payout_id', null),
    sb.from('tailor_advances').select('amount').eq('tailor_id', userId).is('payout_id', null),
  ]);
  if (!earn?.length && !adv?.length) return null;
  const total = (earn ?? []).reduce((a, r) => a + Number(r.amount), 0), advances = (adv ?? []).reduce((a, r) => a + Number(r.amount), 0);
  const pieces = (earn ?? []).reduce((a, r) => a + ((r.lines as { qty: number }[]) ?? []).reduce((b, l) => b + Number(l.qty || 0), 0), 0);
  return (
    <section className="card p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
      <div><h2 className="font-serif text-2xl">{t('paie.myEarnings')}</h2><p className="text-sm text-stone">{t('paie.myEarningsLead')}</p></div>
      <dl className="flex flex-wrap gap-6 text-sm">
        <div><dt className="text-stone">{t('paie.pieces')}</dt><dd className="num text-2xl">{pieces}</dd></div>
        <div><dt className="text-stone">{t('paie.earned')}</dt><dd className="num text-2xl">{formatMoney(total, locale)}</dd></div>
        {advances > 0 && <div><dt className="text-stone">{t('paie.advances')}</dt><dd className="num text-2xl">−{formatMoney(advances, locale)}</dd></div>}
        <div><dt className="text-stone">{t('paie.due')}</dt><dd className="num text-2xl text-gold-dark">{formatMoney(total - advances, locale)}</dd></div>
      </dl>
    </section>
  );
}
