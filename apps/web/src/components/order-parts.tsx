import type { LText, Locale, MeasurementDefinition, OrderStatus } from '@ct/shared';
import { displayValue, formatDate, formatMoney, lt, makeT, MAIN_PATH, progressIndex } from '@ct/shared';
import { GarmentArt } from './garment-art';
import { StepButton } from './step-button';
import type { Sb } from '@/lib/supabase/server';

export interface ItemRow {
  id: string; quantity: number; unit_price: number; line_total: number;
  product_snapshot: { name: LText; slug: string; gender: 'men' | 'women'; parts: ('jacket' | 'trousers' | 'waistcoat' | 'shirt')[]; production_days: number };
  fabric_snapshot: { sku: string; name: LText; composition: string; weight_gsm: number | null; color_name: LText; color_hex: string | null; texture: string | null };
  customizations: { option_code: string; option_name: LText; value_code: string | null; value_name: LText | null; text_value: string | null; price_supplement: number }[];
  snapshot: { id: string; profile_name: string | null; gender: string; values_cm: Record<string, number>; corrected_values_cm: Record<string, number> | null; status: string; review_note: string | null; height_cm: number | null; fit_preference: string | null } | null;
}
export async function loadOrderItems(sb: Sb, orderId: string): Promise<ItemRow[]> {
  const { data } = await sb.from('order_items').select('id,quantity,unit_price,line_total,product_snapshot,fabric_snapshot, customizations:order_customizations(option_code,option_name,value_code,value_name,text_value,price_supplement), snapshot:order_measurement_snapshots(id,profile_name,gender,values_cm,corrected_values_cm,status,review_note,height_cm,fit_preference)').eq('order_id', orderId).order('created_at');
  return ((data ?? []) as unknown as (Omit<ItemRow, 'snapshot'> & { snapshot: ItemRow['snapshot'] | ItemRow['snapshot'][] })[]).map((r) => ({ ...r, snapshot: Array.isArray(r.snapshot) ? r.snapshot[0] ?? null : r.snapshot }));
}

export function Timeline({ status, statuses, history, locale, advance }: { status: string; statuses: OrderStatus[]; history: { to_status: string; created_at: string }[]; locale: Locale; advance?: { orderId: string; area: string } }) {
  const t = makeT(locale);
  const at = progressIndex(status);
  const when = new Map(history.map((h) => [h.to_status, h.created_at]));
  const name = (c: string) => lt(statuses.find((s) => s.code === c)?.name, locale);
  if (status === 'cancelled') return <p className="badge !text-danger !border-danger">{name('cancelled')}</p>;
  return (
    <ol className="relative border-s hairline ms-2 space-y-5" aria-label={t('status.timeline')}>
      {MAIN_PATH.map((c, i) => (
        <li key={c} className="ps-6 relative">
          <span className={`absolute -start-[7px] top-1.5 w-3 h-3 rounded-full ${i < at ? 'bg-ink' : i === at ? 'bg-gold ring-4 ring-gold/25' : 'bg-line'}`} />
          <p className={i <= at ? '' : 'text-stone'}>{name(c)}{status === 'alterations_required' && c === 'fitting' && <span className="badge ms-2">{name('alterations_required')}</span>}</p>
          {when.get(c) && <p className="text-xs text-stone">{formatDate(when.get(c)!, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>}
          {advance && i === at + 1 && <StepButton orderId={advance.orderId} area={advance.area} locale={locale} to={c} primary label={`✓ ${t('status.markStep', { step: name(c) })}`} pendingLabel={t('common.saving')} />}
          {advance && i > at + 1 && <StepButton orderId={advance.orderId} area={advance.area} locale={locale} to={c} label={t('status.jumpTo')} pendingLabel={t('common.saving')} />}
        </li>
      ))}
    </ol>
  );
}

export function ItemDetails({ item, locale, defs, showMeasurements = true, unit = 'cm' }: { item: ItemRow; locale: Locale; defs: MeasurementDefinition[]; showMeasurements?: boolean; unit?: 'cm' | 'in' }) {
  const t = makeT(locale);
  const p = item.product_snapshot, f = item.fabric_snapshot;
  const style = Object.fromEntries(item.customizations.map((c) => [c.option_code === 'jacket_closure' ? 'closure' : c.option_code === 'jacket_buttons' ? 'buttons' : c.option_code, c.value_code ?? undefined]));
  const name = (code: string) => lt(defs.find((d) => d.code === code)?.name, locale) || code;
  return (
    <article className="card p-5 md:p-6 grid md:grid-cols-[160px_1fr] gap-6">
      <div className="bg-[#EFEBE3] max-w-[200px] w-full mx-auto md:max-w-none"><GarmentArt parts={p.parts} gender={p.gender} color={f.color_hex} style={style} className="w-full" title={lt(p.name, locale)} /></div>
      <div className="min-w-0">
        <div className="flex flex-wrap justify-between gap-3"><h3 className="font-serif text-2xl">{lt(p.name, locale)} <span className="text-stone text-base">×{item.quantity}</span></h3><p className="num">{formatMoney(item.line_total, locale)}</p></div>
        <p className="text-sm mt-1"><span className="text-stone">{t('account.fabricRef')}:</span> {lt(f.name, locale)} · <span dir="ltr">{f.sku}</span> · {f.composition}{f.weight_gsm ? ` · ${f.weight_gsm} g/m²` : ''}</p>
        <h4 className="label mt-5">{t('account.customizations')}</h4>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">{item.customizations.map((c) => <div key={c.option_code} className="flex justify-between gap-3 border-b hairline py-1"><dt className="text-stone">{lt(c.option_name, locale)}</dt><dd className="text-end">{c.text_value ?? lt(c.value_name, locale)}</dd></div>)}</dl>
        {showMeasurements && item.snapshot && (
          <>
            <h4 className="label mt-5">{t('account.measurementsSnapshot')} · {item.snapshot.profile_name} <span className={`badge ms-2 ${item.snapshot.status === 'approved' ? '!text-ok' : ''}`}>{item.snapshot.status === 'approved' ? t('measure.verified') : t('measure.notVerified')}</span></h4>
            <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1 text-sm">
              {Object.entries(item.snapshot.values_cm).map(([k, v]) => {
                const c = item.snapshot!.corrected_values_cm?.[k];
                return <div key={k} className="flex justify-between gap-3 border-b hairline py-1"><dt className="text-stone">{name(k)}</dt><dd className="num">{c != null ? <><s className="text-stone me-1">{displayValue(v, unit)}</s>{displayValue(c, unit)}</> : displayValue(v, unit)} {unit}</dd></div>;
              })}
            </dl>
          </>
        )}
      </div>
    </article>
  );
}
