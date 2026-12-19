import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ATELIERS, MONEY_METHODS, formatDate, formatMoney, isAtelier, shopDay, type TKey } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { ActionForm } from '@/components/forms';
import { giveAdvance, payTailor } from '@/lib/actions/pay';

type Earn = { id: string; order_id: string | null; order_number: string | null; lines: { piece: string; qty: number; rate: number; amount: number }[]; amount: number; earned_on: string; payout_id: string | null };
type Adv = { id: string; amount: number; given_on: string; method: string; note: string | null; payout_id: string | null };
type Payout = { id: string; upto: string; gross: number; advances: number; net: number; method: string; paid_at: string };
const METHOD: Record<string, TKey> = { cash: 'caisse.cash', card_terminal: 'caisse.card', bank_transfer: 'caisse.transfer', cheque: 'caisse.cheque' };

export default async function TailorPay({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  await requirePermission(locale, 'payments.manage');
  const sb = (await supabaseServer())!;
  const { data: p } = await sb.from('profiles').select('id,full_name,email,atelier').eq('id', id).maybeSingle();
  if (!p) notFound();
  const [{ data: earn }, { data: adv }, { data: pays }] = await Promise.all([
    sb.from('tailor_earnings').select('id,order_id,order_number,lines,amount,earned_on,payout_id').eq('tailor_id', id).order('earned_on', { ascending: false }).limit(200),
    sb.from('tailor_advances').select('id,amount,given_on,method,note,payout_id').eq('tailor_id', id).order('given_on', { ascending: false }).limit(100),
    sb.from('tailor_payouts').select('id,upto,gross,advances,net,method,paid_at').eq('tailor_id', id).order('paid_at', { ascending: false }).limit(50),
  ]);
  const e = (earn ?? []) as Earn[], a = (adv ?? []) as Adv[];
  const money = (n: number) => formatMoney(Number(n), locale);
  const open = e.filter((x) => !x.payout_id).reduce((s, x) => s + Number(x.amount), 0);
  const advOpen = a.filter((x) => !x.payout_id).reduce((s, x) => s + Number(x.amount), 0);
  const day = (d: string) => formatDate(d, locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const at = isAtelier(p.atelier) ? p.atelier : 'casablanca';
  const ctx = <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="tailor" value={id} /></>;
  const selects = (
    <div className="grid grid-cols-2 gap-3">
      <div><label className="label">{t('paie.atelierPay')}</label><select name="atelier" defaultValue={at} className="field">{ATELIERS.map((x) => <option key={x} value={x}>{t(`work.${x}`)}</option>)}</select></div>
      <div><label className="label">{t('paie.method')}</label><select name="method" defaultValue="cash" className="field">{MONEY_METHODS.map((m) => <option key={m} value={m}>{t(METHOD[m]!)}</option>)}</select></div>
    </div>
  );
  return (
    <div>
      <AdminHeader eyebrow={t('paie.title')} title={p.full_name || p.email || '—'} lead={p.atelier ? t(`work.${at}`) : undefined} />
      <p className="mb-5"><Link href={`/${locale}/admin/tailors`} className="link-u text-sm">← {t('paie.title')}</Link></p>
      <div className="grid gap-3 sm:grid-cols-3 mb-6">
        <div className="card p-5"><p className="text-sm text-stone">{t('paie.earned')}</p><p className="num font-light text-3xl mt-1">{money(open)}</p></div>
        <div className="card p-5"><p className="text-sm text-stone">{t('paie.advances')}</p><p className="num font-light text-3xl mt-1">{advOpen ? `−${money(advOpen)}` : money(0)}</p></div>
        <div className="card p-5 !border-gold"><p className="text-sm text-stone">{t('paie.due')}</p><p className="num font-light text-3xl mt-1 text-gold-dark">{money(open - advOpen)}</p></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6 min-w-0">
          <section className="card p-0 overflow-hidden"><h2 className="font-serif text-2xl px-6 pt-5 pb-3">{t('paie.lines')}</h2>
            {e.length === 0 ? <p className="px-6 pb-6 text-sm text-stone">{t('paie.noLines')}</p> : (
              <table className="table table-fixed"><thead><tr><th className="w-[7rem]">{t('paie.date')}</th><th>{t('paie.order')}</th><th className="w-[8rem] !text-end">{t('paie.amount')}</th><th className="hidden sm:table-cell w-[6.5rem]">{t('common.status')}</th></tr></thead>
                <tbody>{e.map((x) => (
                  <tr key={x.id} className={x.payout_id ? 'opacity-60' : ''}><td data-label={t('paie.date')}>{day(x.earned_on)}</td>
                    <td data-label={t('paie.order')} className="min-w-0">{x.order_id ? <Link href={`/${locale}/admin/orders/${x.order_id}`} className="link-u" dir="ltr">{x.order_number}</Link> : x.order_number}
                      <span className="block text-xs text-stone truncate">{x.lines.map((l) => `${l.qty}× ${t(`paie.piece_${l.piece}` as TKey)}${l.piece === 'retouche' ? ` (${l.rate} %)` : ` · ${money(l.rate)}`}`).join(' · ')}</span></td>
                    <td data-label={t('paie.amount')} className="num">{money(x.amount)}</td>
                    <td data-label={t('common.status')} className="hidden sm:table-cell"><span className={`badge ${x.payout_id ? '!text-ok !border-ok/40' : ''}`}>{x.payout_id ? t('paie.paidStatus') : t('paie.unpaid')}</span></td></tr>
                ))}</tbody></table>)}
          </section>
          <section className="card p-6"><h2 className="font-serif text-2xl mb-3">{t('paie.payouts')}</h2>
            {(pays ?? []).length === 0 ? <p className="text-sm text-stone">{t('paie.noPayouts')}</p> : <ul className="divide-y divide-line text-sm">{((pays ?? []) as Payout[]).map((x) => (
              <li key={x.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3"><span>{t('paie.paidOn')} {day(x.paid_at)} · {t(METHOD[x.method] ?? 'caisse.other')}</span>
                <span className="num">{money(x.net)}</span><a href={`/api/payouts/${x.id}?locale=${locale}`} target="_blank" rel="noopener noreferrer" className="link-u text-xs text-gold-dark">{t('paie.slip')}</a></li>))}</ul>}
          </section>
        </div>
        <div className="space-y-6 min-w-0">
          <section className="card p-6"><h2 className="font-serif text-2xl">{t('paie.pay')}</h2>
            <ActionForm action={payTailor} submit={t('paie.pay')} pendingLabel={t('common.saving')} className="mt-3 grid gap-3">
              {ctx}
              <div><label className="label" htmlFor="p-upto">{t('paie.payUpto')}</label><input id="p-upto" type="date" name="upto" max={shopDay()} defaultValue={shopDay()} className="field" /></div>
              {selects}
              <div><label className="label" htmlFor="p-note">{t('paie.note')}</label><input id="p-note" name="note" maxLength={1000} className="field" /></div>
            </ActionForm>
          </section>
          <section className="card p-6"><h2 className="font-serif text-2xl">{t('paie.advance')}</h2>
            <ActionForm action={giveAdvance} submit={t('paie.advance')} pendingLabel={t('common.saving')} className="mt-3 grid gap-3" resetOnOk>
              {ctx}
              <div><label className="label" htmlFor="a-amt">{t('paie.amount')}</label><input id="a-amt" name="amount" inputMode="decimal" required className="field" placeholder="0" /></div>
              {selects}
              <div><label className="label" htmlFor="a-note">{t('paie.note')}</label><input id="a-note" name="note" maxLength={1000} className="field" /></div>
            </ActionForm>
            {a.length > 0 && <ul className="divide-y divide-line text-sm mt-4">{a.slice(0, 10).map((x) => (
              <li key={x.id} className={`py-2 flex justify-between gap-3 ${x.payout_id ? 'opacity-60' : ''}`}><span>{day(x.given_on)}{x.note ? ` · ${x.note}` : ''}</span><span className="num">{money(x.amount)}</span></li>))}</ul>}
          </section>
        </div>
      </div>
    </div>
  );
}
