import type { LText, Locale, MeasurementDefinition, OrderStatus } from '@ct/shared';
import { catalogueDetails, catalogueModel, catalogueNo, cataloguePhoto, catalogueTitle, snapshotDual, formatDate, formatMoney, groupByMeasure, lt, makeT, MAIN_PATH, progressIndex, CLIENT_FABRIC_SKU } from '@ct/shared';
import { GarmentArt, modelClosure } from './garment-art';
import { imageSrc } from './ui';
import { StepButton } from './step-button';
import type { Sb } from '@/lib/supabase/server';
import { catalogueKeys } from '@/lib/catalogue-order';

export interface ItemRow {
  /** number of the printed catalogue ("v2-33") */ catalog_model?: string | null;
  id: string; quantity: number; unit_price: number; line_total: number;
  price_breakdown?: { manual?: boolean; computed_unit_price?: number } | null;
  product_snapshot: { name: LText; slug: string; gender: 'men' | 'women'; parts: ('jacket' | 'trousers' | 'waistcoat' | 'shirt')[]; production_days: number };
  fabric_snapshot: { sku: string; name: LText; composition: string; weight_gsm: number | null; color_name: LText; color_hex: string | null; texture: string | null };
  customizations: { option_code: string; option_name: LText; value_code: string | null; value_name: LText | null; text_value: string | null; price_supplement: number }[];
  product?: { images: { storage_path: string | null; external_url: string | null; alt: LText; sort: number }[] } | null;
  snapshot: { id: string; profile_name: string | null; gender: string; values_cm: Record<string, number>; values2_cm?: Record<string, number> | null; corrected_values_cm: Record<string, number> | null; corrected_values2_cm?: Record<string, number | null> | null; status: string; review_note: string | null; height_cm: number | null; fit_preference: string | null; source?: { notes: string | null } | null } | null;
}
export async function loadOrderItems(sb: Sb, orderId: string): Promise<ItemRow[]> {
  const [{ data }, keys] = await Promise.all([sb.from('order_items').select('id,quantity,unit_price,line_total,price_breakdown,product_snapshot,fabric_snapshot, product:products(images:product_images(storage_path,external_url,alt,sort)), customizations:order_customizations(option_code,option_name,value_code,value_name,text_value,price_supplement), snapshot:order_measurement_snapshots(id,profile_name,gender,values_cm,values2_cm,corrected_values_cm,corrected_values2_cm,status,review_note,height_cm,fit_preference,source:measurement_profiles(notes))').eq('order_id', orderId).order('created_at'), catalogueKeys(sb, orderId)]);
  return ((data ?? []) as unknown as (Omit<ItemRow, 'snapshot'> & { snapshot: ItemRow['snapshot'] | ItemRow['snapshot'][] })[]).map((r) => ({ ...r, catalog_model: keys.get(r.id) ?? null, snapshot: Array.isArray(r.snapshot) ? r.snapshot[0] ?? null : r.snapshot }));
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

export function ItemDetails({ item, locale, defs, showMeasurements = true, unit = 'cm', priceSlot, editSlot }: { item: ItemRow; locale: Locale; defs: MeasurementDefinition[]; showMeasurements?: boolean; unit?: 'cm' | 'in'; priceSlot?: React.ReactNode; editSlot?: React.ReactNode }) {
  const t = makeT(locale);
  const p = item.product_snapshot, f = item.fabric_snapshot;
  const style = { closure: modelClosure(p.slug), ...Object.fromEntries(item.customizations.map((c) => [c.option_code === 'jacket_closure' ? 'closure' : c.option_code === 'jacket_buttons' ? 'buttons' : c.option_code, c.value_code ?? undefined])) };
  const name = (code: string) => lt(defs.find((d) => d.code === code)?.name, locale) || code;
  const prod = Array.isArray(item.product) ? item.product[0] : item.product;
  const model = catalogueModel(item.catalog_model);
  const title = model ? lt(catalogueTitle(model), locale) : lt(p.name, locale);
  const photo = [...(prod?.images ?? [])].sort((a, b) => a.sort - b.sort)[0];
  return (
    <article className="card p-5 md:p-6 @container"><div className="grid @lg:grid-cols-[170px_minmax(0,1fr)] gap-6">
      <div className="relative bg-[#EFEBE3] max-w-[220px] w-full mx-auto @lg:max-w-none rounded-lg overflow-hidden self-start">
        {photo || model
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={model ? cataloguePhoto(model, 'half') : imageSrc(photo as never)} alt={title} loading="lazy" className="w-full aspect-[4/5] object-cover object-top" />
          : <GarmentArt parts={p.parts} gender={p.gender} color={f.color_hex} style={style} className="w-full" title={lt(p.name, locale)} />}
        {photo && f.sku && <span className="absolute bottom-2 start-2 inline-flex items-center rounded-full bg-ink/75 text-ivory text-[10px] px-2.5 py-1 backdrop-blur max-w-[90%]"><span className="truncate">{f.sku !== CLIENT_FABRIC_SKU && <><span className="font-semibold tracking-[0.06em]" dir="ltr">{f.sku}</span> · </>}{lt(f.name, locale)}</span></span>}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap justify-between gap-3"><h3 className="font-serif text-2xl">{model && <span className="text-gold-dark" dir="ltr">{catalogueNo(model)} </span>}{title} <span className="text-stone text-base">×{item.quantity}</span></h3><div className="ms-auto"><p className="num text-end">{formatMoney(item.line_total, locale)}</p>{priceSlot}</div></div>
        <p className="text-sm mt-1"><span className="text-stone">{t('account.fabricRef')}:</span> {lt(f.name, locale)}{f.sku !== CLIENT_FABRIC_SKU && <> · <span dir="ltr">{f.sku}</span> · {f.composition}</>}{f.weight_gsm ? ` · ${f.weight_gsm} g/m²` : ''}</p>
        {editSlot}
        {model && (
          <>
            <h4 className="label mt-5">{t('cat.model')}</h4>
            <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-x-6 gap-y-0.5 text-sm">{catalogueDetails(model).map((x) => <div key={x.label.fr} className="flex justify-between items-baseline gap-3 border-b hairline py-1.5 min-w-0"><dt className="text-stone min-w-0">{lt(x.label, locale)}</dt><dd className="text-end min-w-0">{lt(x.value, locale)}</dd></div>)}</dl>
            <div className="flex gap-3 mt-4">
              {(['full', 'back', 'fabric'] as const).map((k) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={k} src={cataloguePhoto(model, k)} alt={t(`cat.${k}`)} loading="lazy" className={`h-40 flex-1 min-w-0 max-w-32 rounded-lg ${k === 'fabric' ? 'object-cover' : 'object-contain bg-white'}`} />
              ))}
            </div>
          </>
        )}
        <h4 className="label mt-5">{t('account.customizations')}</h4>
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-x-6 gap-y-0.5 text-sm">{item.customizations.map((c) => <div key={c.option_code} className="flex justify-between items-baseline gap-3 border-b hairline py-1.5 min-w-0"><dt className="text-stone min-w-0">{lt(c.option_name, locale)}</dt><dd className="text-end min-w-0 break-words">{c.text_value ?? lt(c.value_name, locale)}</dd></div>)}</dl>
        {showMeasurements && item.snapshot && (
          <>
            <h4 className="label mt-5">{t('account.measurementsSnapshot')} · {item.snapshot.profile_name} <span className={`badge ms-2 ${item.snapshot.status === 'approved' ? '!text-ok' : ''}`}>{item.snapshot.status === 'approved' ? t('measure.verified') : t('measure.notVerified')}</span></h4>
            {groupByMeasure(Object.entries(item.snapshot.values_cm).sort(([a], [b]) => defs.findIndex((d) => d.code === a) - defs.findIndex((d) => d.code === b)), ([k]) => k).map(({ group, items }) => (
              <div key={group} className="mt-2">
                <p className="text-[11px] uppercase tracking-[0.14em] text-gold-dark mb-1">{t(`measure.group_${group}`)}</p>
                <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,10.5rem),1fr))] gap-x-6 gap-y-0.5 text-sm">
                  {items.map(([k]) => {
                    const { orig, fixed } = snapshotDual(item.snapshot!, k, unit);
                    return <div key={k} className="flex justify-between items-baseline gap-2 border-b hairline py-1.5 min-w-0"><dt className="text-stone min-w-0 break-words">{name(k)}</dt><dd className="num shrink-0" dir="ltr">{fixed != null ? <><s className="text-stone me-1">{orig}</s>{fixed}</> : orig} {unit}</dd></div>;
                  })}
                </dl>
              </div>
            ))}
            {item.snapshot.source?.notes && <p className="text-sm mt-3 rounded-lg bg-[#F3EEE6] px-3 py-2 whitespace-pre-line"><span className="text-[11px] uppercase tracking-[0.14em] text-gold-dark me-2">{t('measure.observation')}</span>{item.snapshot.source.notes}</p>}
          </>
        )}
      </div>
    </div></article>
  );
}

/** Workshop + kind of work for one order: "Agadir · Costume · Fait main" / "Casablanca · Retouche". */
export function WorkTags({ order, locale, className = '' }: { order: { atelier?: string | null; service?: string | null; make?: string | null }; locale: Locale; className?: string }) {
  const t = makeT(locale);
  const at = order.atelier === 'casablanca' || order.atelier === 'agadir' ? order.atelier : null;
  const svc = order.service === 'retouche' ? 'retouche' : 'costume';
  const mk = svc === 'costume' && (order.make === 'machine' || order.make === 'handmade') ? order.make : null;
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {at && <span className="badge">{t('work.atelier')} {t(`work.${at}`)}</span>}
      <span className={`badge ${svc === 'retouche' ? '!border-gold !text-gold-dark' : ''}`}>{t(svc === 'retouche' ? 'work.retouche' : 'work.costumeShort')}{mk ? ` · ${t(`work.${mk}`)}` : ''}</span>
    </span>
  );
}

/** Alteration jobs of a "retouche" order, with prices when the viewer may see money. */
export function RetoucheLines({ lines, locale, showPrices = true }: { lines: { label: string; price: number }[]; locale: Locale; showPrices?: boolean }) {
  const t = makeT(locale);
  const total = lines.reduce((a, l) => a + Number(l.price), 0);
  return (
    <article className="card p-5 md:p-6">
      <p className="eyebrow">{t('work.retouche')}</p>
      <h2 className="font-serif text-2xl mt-1">{t('work.lines')}</h2>
      <ul className="mt-4 divide-y divide-line text-sm">
        {lines.map((l, i) => (
          <li key={i} className="flex items-start justify-between gap-4 py-2.5">
            <span className="flex gap-3 min-w-0"><span className="text-gold-dark num w-5 shrink-0">{i + 1}.</span><span className="break-words">{l.label}</span></span>
            {showPrices && <span className="num whitespace-nowrap">{formatMoney(Number(l.price), locale)}</span>}
          </li>
        ))}
      </ul>
      {showPrices && <p className="flex justify-between border-t border-ink pt-3 mt-1 text-sm font-medium"><span>{t('common.total')}</span><span className="num">{formatMoney(total, locale)}</span></p>}
    </article>
  );
}
