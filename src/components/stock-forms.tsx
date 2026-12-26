'use client';
import { useState } from 'react';
import { ATELIERS, MONEY_METHODS, SUPPLY_CATEGORIES, SUPPLY_UNITS, makeT, type Locale, type StockKind } from '@ct/shared';
import { addSupply, recordMovement } from '@/lib/actions/stock';
import { ActionForm } from './forms';

const METHOD_KEY = { cash: 'caisse.cash', card_terminal: 'caisse.card', bank_transfer: 'caisse.transfer', cheque: 'caisse.cheque' } as const;

/** Stock movement for a fabric (typed reference) or a supply (picked in the list). The fields follow the movement kind. */
export function MovementForm({ locale, mode, refs, supplies, suppliers, atelier, canPay }: {
  locale: Locale; mode: 'fabric' | 'supply'; refs: string[]; supplies: { id: string; name: string; unit: string }[]; suppliers: { id: string; name: string }[]; atelier: string; canPay: boolean;
}) {
  const t = makeT(locale);
  const [kind, setKind] = useState<StockKind>('purchase');
  const [pay, setPay] = useState('');
  const kinds: StockKind[] = ['purchase', 'use', 'return', 'adjust'];
  const sid = `mv-${mode}`;
  return (
    <ActionForm action={recordMovement} submit={t('stock.save')} pendingLabel={t('common.saving')} resetOnOk>
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="kind" value={kind} />
      <fieldset><legend className="label">{t('stock.kind')}</legend>
        <div className="flex flex-wrap gap-2">{kinds.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded-full border px-3.5 py-1.5 text-sm ${kind === k ? 'bg-ink text-ivory border-ink' : 'bg-white border-line hover:border-gold'}`}>{t(`stock.kind_${k}`)}</button>)}</div>
      </fieldset>
      <div className="grid sm:grid-cols-2 gap-3 mt-4">
        {mode === 'fabric' ? (
          <div><label className="label" htmlFor={`${sid}-ref`}>{t('stock.ref')}</label>
            <input id={`${sid}-ref`} name="fabric_ref" required list={`${sid}-refs`} autoComplete="off" className="field uppercase tracking-[0.06em] placeholder:normal-case placeholder:tracking-normal" placeholder={t('stock.refPh')} />
            <datalist id={`${sid}-refs`}>{refs.map((r) => <option key={r} value={r} />)}</datalist></div>
        ) : (
          <div><label className="label" htmlFor={`${sid}-sup`}>{t('stock.item')}</label>
            <select id={`${sid}-sup`} name="supply_id" required className="field">{supplies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        )}
        <div><label className="label" htmlFor={`${sid}-q`}>{kind === 'adjust' ? t('stock.counted') : mode === 'fabric' ? t('stock.meters') : t('stock.qty')}</label>
          <input id={`${sid}-q`} name="qty" required inputMode="decimal" className="field" placeholder="0" /></div>
        {kind === 'purchase' && <>
          <div><label className="label" htmlFor={`${sid}-c`}>{t('stock.cost')} (DH)</label><input id={`${sid}-c`} name="unit_cost" inputMode="decimal" className="field" placeholder="0" /></div>
          <div><label className="label" htmlFor={`${sid}-s`}>{t('stock.supplier')}</label>
            <select id={`${sid}-s`} name="supplier_id" className="field"><option value="">—</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        </>}
        {(kind === 'use' || kind === 'return') && <div><label className="label" htmlFor={`${sid}-o`}>{t('stock.order')}</label><input id={`${sid}-o`} name="order_number" className="field uppercase" placeholder={t('stock.orderPh')} /></div>}
        <div><label className="label" htmlFor={`${sid}-a`}>{t('stock.atelier')}</label>
          <select id={`${sid}-a`} name="atelier" defaultValue={atelier} className="field">{ATELIERS.map((a) => <option key={a} value={a}>{t(`work.${a}`)}</option>)}</select></div>
        {kind === 'purchase' && canPay && <div><label className="label" htmlFor={`${sid}-p`}>{t('caisse.method')}</label>
          <select id={`${sid}-p`} name="pay_method" value={pay} onChange={(e) => setPay(e.target.value)} className="field"><option value="">{t('stock.payNo')}</option>{MONEY_METHODS.map((m) => <option key={m} value={m}>{t('stock.payNow')} · {t(METHOD_KEY[m])}</option>)}</select></div>}
        <div className="sm:col-span-2"><label className="label" htmlFor={`${sid}-n`}>{t('stock.note')}</label><input id={`${sid}-n`} name="note" maxLength={500} className="field" /></div>
      </div>
    </ActionForm>
  );
}

export function SupplyForm({ locale, suppliers }: { locale: Locale; suppliers: { id: string; name: string }[] }) {
  const t = makeT(locale);
  return (
    <ActionForm action={addSupply} submit={t('stock.addSupply')} pendingLabel={t('common.saving')} resetOnOk>
      <input type="hidden" name="locale" value={locale} />
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2"><label className="label" htmlFor="sp-n">{t('stock.supplyName')}</label><input id="sp-n" name="name" required maxLength={120} className="field" placeholder="Ex. : Boutons corne 20 mm" /></div>
        <div><label className="label" htmlFor="sp-c">{t('stock.category')}</label><select id="sp-c" name="category" className="field">{SUPPLY_CATEGORIES.map((c) => <option key={c} value={c}>{t(`stock.cat_${c}`)}</option>)}</select></div>
        <div><label className="label" htmlFor="sp-u">{t('stock.unit')}</label><select id="sp-u" name="unit" className="field">{SUPPLY_UNITS.map((u) => <option key={u} value={u}>{t(`stock.unit_${u}`)}</option>)}</select></div>
        <div><label className="label" htmlFor="sp-r">{t('stock.reorder')}</label><input id="sp-r" name="reorder_level" inputMode="decimal" className="field" placeholder="0" /></div>
        <div><label className="label" htmlFor="sp-k">{t('stock.cost')} (DH)</label><input id="sp-k" name="unit_cost" inputMode="decimal" className="field" placeholder="0" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="sp-s">{t('stock.supplier')}</label><select id="sp-s" name="supplier_id" className="field"><option value="">—</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      </div>
    </ActionForm>
  );
}
