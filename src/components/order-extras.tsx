import { ATELIERS, formatDate, makeT, qcChecks, type Locale, type SupplyUnit } from '@ct/shared';
import { recordMovement, receiveTransfer, saveQc, transferOrder } from '@/lib/actions/stock';
import { ActionForm } from './forms';

type Ctx = React.ReactNode;
const dt = (iso: string, locale: Locale) => formatDate(iso, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });

/** Check list the workshop ticks before the order can be marked "Prêt" (enforced by transition_order). */
export function QcCard({ locale, ctx, service, qc }: { locale: Locale; ctx: Ctx; service: string; qc: { checks: string[]; passed: boolean; note: string | null; checked_at: string; by: string | null } | null }) {
  const t = makeT(locale);
  const list = qcChecks(service);
  return (
    <section className={`card p-5 text-sm ${qc?.passed ? '' : 'border-gold/60'}`}>
      <div className="flex items-center justify-between gap-2"><h2 className="label !mb-0">{t('qc.title')}</h2>
        <span className={`badge ${qc?.passed ? '!text-ok !border-ok/40' : '!text-gold-dark !border-gold'}`}>{qc?.passed ? t('qc.passed') : t('qc.pending')}</span></div>
      {qc?.passed ? <p className="text-xs text-stone mt-2">{t('qc.by', { name: qc.by ?? '—', date: dt(qc.checked_at, locale) })}</p> : <p className="text-xs text-stone mt-2">{t('qc.lead')}</p>}
      <ActionForm action={saveQc} submit={t('qc.save')} pendingLabel={t('common.saving')}>
        {ctx}
        <fieldset className="mt-3 space-y-2">
          <legend className="sr-only">{t('qc.title')}</legend>
          {list.map((c) => <label key={c} className="flex items-center gap-2.5"><input type="checkbox" name="checks" value={c} defaultChecked={qc?.checks.includes(c)} className="accent-[#B69A6A] w-4 h-4 shrink-0" />{t(`qc.${c}`)}</label>)}
        </fieldset>
        <input name="note" maxLength={1000} defaultValue={qc?.note ?? ''} placeholder={t('qc.note')} className="field !min-h-10 mt-3" aria-label={t('qc.note')} />
      </ActionForm>
    </section>
  );
}

export interface TransferRow { id: string; from_atelier: string; to_atelier: string; note: string | null; sent_at: string; received_at: string | null }

/** Production workshop: send the order to the other workshop, mark it received. */
export function TransferCard({ locale, ctx, atelier, production, transfers, canSend }: { locale: Locale; ctx: Ctx; atelier: string | null; production: string | null; transfers: TransferRow[]; canSend: boolean }) {
  const t = makeT(locale);
  const name = (a: string | null) => (a === 'casablanca' || a === 'agadir' ? t(`work.${a}`) : '—');
  const here = production ?? atelier;
  const open = transfers.find((x) => !x.received_at);
  return (
    <section className="card p-5 text-sm">
      <h2 className="label">{t('transfer.title')}</h2>
      {!atelier ? <p className="text-stone">{t('transfer.noAtelier')}</p> : <>
        <p className="text-xs text-stone -mt-1">{t('transfer.lead', { atelier: name(atelier) })}</p>
        <p className="font-medium mt-2">{production ? t('transfer.madeIn', { atelier: name(production) }) : t('transfer.same')}</p>
        {open && (
          <div className="mt-3 rounded-lg bg-gold/10 border border-gold/40 p-3">
            <p>{t('transfer.onRoad', { atelier: name(open.to_atelier) })}</p>
            <p className="text-xs text-stone">{t('transfer.sent', { atelier: name(open.to_atelier), date: dt(open.sent_at, locale) })}{open.note ? ` · ${open.note}` : ''}</p>
            <ActionForm action={receiveTransfer} submit={t('transfer.receive')} pendingLabel={t('common.saving')}>{ctx}<input type="hidden" name="transfer_id" value={open.id} /></ActionForm>
          </div>
        )}
        {canSend && ATELIERS.filter((a) => a !== here).map((a) => (
          <ActionForm key={a} action={transferOrder} submit={t('transfer.send', { atelier: name(a) })} pendingLabel={t('common.saving')} className="border-t hairline mt-3 pt-3">
            {ctx}<input type="hidden" name="to" value={a} />
            <input name="note" maxLength={500} placeholder={t('transfer.note')} className="field !min-h-10" aria-label={t('transfer.note')} />
          </ActionForm>
        ))}
        {transfers.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-xs text-stone">{t('transfer.history')} ({transfers.length})</summary>
          <ul className="mt-2 space-y-1 text-xs">{transfers.map((x) => <li key={x.id}>{name(x.from_atelier)} → {name(x.to_atelier)} · {dt(x.sent_at, locale)}{x.received_at ? ` · ${t('transfer.received', { date: dt(x.received_at, locale) })}` : ''}</li>)}</ul></details>}
      </>}
    </section>
  );
}

export interface UsedRow { id: string; kind: string; qty: number; created_at: string; fabric: { sku: string } | null; supply: { name: string; unit: string } | null; note: string | null }

/** Fabric metres and supplies taken from the stock for this order. */
export function StockUseCard({ locale, ctx, used, fabricRefs, supplies }: { locale: Locale; ctx: Ctx; used: UsedRow[]; fabricRefs: string[]; supplies: { id: string; name: string; unit: string }[] }) {
  const t = makeT(locale);
  const unit = (u: string) => t(`stock.unit_${u as SupplyUnit}`);
  return (
    <section className="card p-6">
      <h2 className="font-serif text-2xl">{t('stock.used')}</h2>
      <p className="text-sm text-stone mt-1">{t('stock.usedLead')}</p>
      {used.length ? (
        <ul className="mt-4 divide-y divide-line text-sm">{used.map((u) => (
          <li key={u.id} className="flex flex-wrap justify-between gap-3 py-2">
            <span>{u.fabric ? <span dir="ltr" className="font-medium tracking-[0.04em]">{u.fabric.sku}</span> : u.supply?.name}<span className="text-stone"> · {t(`stock.kind_${u.kind as 'use'}`)}{u.note ? ` · ${u.note}` : ''}</span></span>
            <span className="num">{Math.abs(u.qty).toLocaleString(locale === 'ar' ? 'ar-MA' : locale === 'de' ? 'de-DE' : 'fr-FR')} {u.fabric ? 'm' : unit(u.supply?.unit ?? 'piece')} <span className="text-stone text-xs ms-2">{dt(u.created_at, locale)}</span></span>
          </li>
        ))}</ul>
      ) : <p className="text-sm text-stone mt-3">{t('stock.noneUsed')}</p>}
      <div className="grid md:grid-cols-2 gap-6 mt-5 border-t hairline pt-4">
        <ActionForm action={recordMovement} submit={t('stock.useFabric')} pendingLabel={t('common.saving')} resetOnOk>
          {ctx}<input type="hidden" name="kind" value="use" />
          <label className="label" htmlFor="use-ref">{t('stock.ref')}</label>
          <input id="use-ref" name="fabric_ref" required list="use-refs" defaultValue={fabricRefs[0] ?? ''} className="field uppercase tracking-[0.06em]" placeholder={t('stock.refPh')} />
          <datalist id="use-refs">{fabricRefs.map((r) => <option key={r} value={r} />)}</datalist>
          <label className="label mt-2" htmlFor="use-m">{t('stock.meters')}</label>
          <input id="use-m" name="qty" required inputMode="decimal" className="field max-w-[160px]" placeholder="3,2" />
        </ActionForm>
        {supplies.length > 0 && (
          <ActionForm action={recordMovement} submit={t('stock.useSupply')} pendingLabel={t('common.saving')} resetOnOk>
            {ctx}<input type="hidden" name="kind" value="use" />
            <label className="label" htmlFor="use-sup">{t('stock.supplies')}</label>
            <select id="use-sup" name="supply_id" required className="field">{supplies.map((s) => <option key={s.id} value={s.id}>{s.name} ({unit(s.unit)})</option>)}</select>
            <label className="label mt-2" htmlFor="use-q">{t('stock.qty')}</label>
            <input id="use-q" name="qty" required inputMode="decimal" className="field max-w-[160px]" placeholder="1" />
          </ActionForm>
        )}
      </div>
    </section>
  );
}
