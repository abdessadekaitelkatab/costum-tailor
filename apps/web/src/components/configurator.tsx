'use client';
import { useEffect, useMemo, useState } from 'react';
import { unstable_rethrow, useRouter } from 'next/navigation';
import type { Fabric, FxRates, Locale, Quote, Selections } from '@ct/shared';
import { ATELIERS, MAKES, catalogueModel, cataloguePhoto, catalogueSetsButtons, catalogueTitle, errorKey, formatMoney, lt, makeT, type TKey, CLIENT_FABRIC_SKU } from '@ct/shared';
import type { OptionWithValues, ProductCard } from '@/lib/catalog';
import { supabaseBrowser } from '@/lib/supabase/client';
import { bag } from '@/lib/bag';
import { ensureFabricRefAction, staffPlaceOrderAction } from '@/lib/actions/admin';
import { agreedPrice } from '@/lib/agreed-price';
import { addOrderPieceAction, updateOrderPieceAction } from '@/lib/actions/order-pieces';
import { useDraft } from '@/lib/drafts';
import { DraftNotice } from './drafts';
import { GarmentArt, modelClosure, type GarmentStyle } from './garment-art';
import { hasOptionArt, OptionArt } from './option-art';
import { fabricTexture, imageSrc, isCheck } from './ui';
import { startNavProgress } from './nav-progress';
import { emptyPay, PayAmount, payIncomplete, payInput, payMad } from './pay-amount';

/** In-shop order mode: staff configure a garment for a client and save the order directly (server prices it). */
export interface ShopMode { customerId: string; customerName?: string; profiles: { id: string; name: string }[]; profileId?: string; payments: string[]; rates?: FxRates; newProfileHref: string; atelier?: string | null; make?: string | null;
  /** add the piece to this saved order instead of opening a new one */ addTo?: { orderId: string; orderNumber: string }; groups?: string[];
  /** false while the database cannot take an agreed price yet */ priceReady?: boolean;
  /** rewrite this piece of a saved order instead of adding one */ edit?: { orderId: string; orderNumber: string; itemId: string; quantity: number; price: number | null; fabric?: Fabric | null; clientFabric?: { id: string; description: string; meters: number | null } | null } }
interface Props { locale: Locale; product: ProductCard; fabrics: Fabric[]; options: OptionWithValues[]; signedIn: boolean; initial?: { fabric_id?: string | null; selections?: Selections }; shop?: ShopMode;
  /** model of the printed catalogue being ordered ("v2-33"): its photos are shown, its number is saved on the piece */ catalogue?: string | null }
const STEP_KEYS: Record<string, TKey> = { fabric: 'config.stepFabric', jacket: 'config.stepJacket', trousers: 'config.stepTrousers', waistcoat: 'config.stepWaistcoat', shirt: 'config.stepShirt', extras: 'config.stepExtras', summary: 'config.stepSummary' };

/** The client's own fabric (reserved reference, no supplement): described on the order, printed on the receipt. */
const clientFabric = (id: string) => ({ id, sku: CLIENT_FABRIC_SKU, name: { fr: 'Tissu du client', en: 'Client’s fabric', ar: 'ثوب الزبون', de: 'Stoff des Kunden' }, composition: '', weight_gsm: null, color_name: {}, color_hex: null, texture: null, pattern: null, season: null, supplier_id: null, price_supplement: 0, image_path: null, image_url: null, available: true, active: true, is_demo: false, sort: -1 } as Fabric);

export function Configurator({ locale, product, fabrics: allFabrics, options, signedIn, initial, shop, catalogue }: Props) {
  const model = catalogueModel(catalogue);
  const fabricList = useMemo(() => allFabrics.filter((f) => f.sku !== CLIENT_FABRIC_SKU), [allFabrics]);
  const t = makeT(locale);
  const router = useRouter();
  const editing = shop?.edit;
  const [extra, setExtra] = useState<Fabric[]>(editing?.fabric ? [editing.fabric] : []);
  const fabrics = useMemo(() => [...fabricList, ...extra.filter((e) => e.sku !== CLIENT_FABRIC_SKU && !fabricList.some((f) => f.id === e.id))], [fabricList, extra]);
  // fabric brought by the client (reserved reference, no supplement): described here, printed on the receipt
  const [clientFab, setClientFab] = useState<Fabric | null>(editing?.clientFabric ? clientFabric(editing.clientFabric.id) : null);
  const [cfDesc, setCfDesc] = useState(editing?.clientFabric?.description ?? '');
  const [cfMeters, setCfMeters] = useState(editing?.clientFabric?.meters != null ? String(editing.clientFabric.meters).replace('.', ',') : '');
  const avail = fabricList.filter((f) => f.available);
  const photo = (product.images ?? [])[0];
  const [view, setView] = useState<'photo' | 'drawing'>('photo');
  // in the shop the fabric is typed by its reference: nothing is pre-selected
  const [fabricId, setFabricId] = useState<string>(initial?.fabric_id && (avail.some((f) => f.id === initial.fabric_id) || editing) ? initial.fabric_id : shop ? '' : avail[0]?.id ?? '');
  const [chosen, setChosen] = useState<Record<string, string[]>>(() => {
    const m: Record<string, string[]> = {};
    for (const o of options) {
      const fromInitial = o.values.filter((v) => initial?.selections?.values?.includes(v.id)).map((v) => v.id);
      m[o.id] = fromInitial.length ? fromInitial : o.values.filter((v) => v.is_default).slice(0, 1).map((v) => v.id);
    }
    // start from the model's own cut: a 1-, 3- or 4-button (double-breasted) model opens with that count
    if (!initial?.selections?.values?.length) {
      const set = (code: string, value: string) => { const o = options.find((x) => x.code === code); const v = o?.values.find((x) => x.code === value); if (o && v) m[o.id] = [v.id]; };
      const sl = product.slug;
      if (/double-breasted|tuxedo-db|womens-double/.test(sl)) { set('jacket_buttons', 'four'); set('jacket_collar', 'croise'); }
      else if (/one-button|tuxedo|dinner|womens-tuxedo/.test(sl)) set('jacket_buttons', 'one');
      else if (/three-button/.test(sl)) set('jacket_buttons', 'three');
      if (/mandarin/.test(sl)) set('lapel', 'mandarin');
      if (/tuxedo|dinner/.test(sl)) set('lapel', 'peak');
      if (/three-piece/.test(sl)) set('waistcoat_style', 'single_5');
    }
    return m;
  });
  const [texts, setTexts] = useState<Record<string, string>>(initial?.selections?.texts ?? {});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [qErr, setQErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [qty, setQty] = useState(editing?.quantity ?? 1);
  const [profileId, setProfileId] = useState(shop?.profileId ?? shop?.profiles[0]?.id ?? '');
  const [payment, setPayment] = useState(shop?.payments[0] ?? '');
  const [notes, setNotes] = useState('');
  const [placing, setPlacing] = useState(false);
  const [delivery, setDelivery] = useState<'pickup' | 'delivery'>('pickup');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [fittingAt, setFittingAt] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [adv, setAdv] = useState(emptyPay);
  const [agreed, setAgreed] = useState(editing?.price != null ? String(editing.price) : '');   // price agreed with this client (staff), empty = catalogue price
  // in the shop there is no catalogue price: staff type the price agreed with each client
  const shopPrice = !!shop && shop.priceReady !== false;
  const agreedNum = shopPrice ? agreedPrice(agreed) : null;
  const needPrice = shopPrice && agreedNum === null;
  const orderTotal = quote && !needPrice ? (agreedNum ?? quote.unit_price) * qty : undefined;
  const [atelier, setAtelier] = useState(shop?.atelier ?? '');
  const [make, setMake] = useState(shop?.make ?? '');
  const [group, setGroup] = useState('');

  const steps = useMemo(() => ['fabric', ...(['jacket', 'trousers', 'waistcoat', 'shirt', 'extras'] as const).filter((p) => options.some((o) => o.part === p)), 'summary'], [options]);
  const [step, setStep] = useState('fabric');
  const [fq, setFq] = useState('');
  const fnorm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shownFabrics = fq.trim() ? fabrics.filter((f) => fnorm(`${f.sku} ${lt(f.name, locale)} ${f.composition ?? ''}`).includes(fnorm(fq.trim()))) : fabrics;
  // staff: everything chosen or typed is kept on the device until the order is saved
  const draft = useDraft({
    id: shop ? `order:${shop.customerId}:${product.slug}:${model?.key ?? ''}:${shop.edit?.itemId ?? shop.addTo?.orderId ?? 'new'}` : null,
    label: shop?.edit ? `${t('edit.piece')} ${shop.edit.orderNumber}` : shop?.addTo ? `${t('piece.add')} ${shop.addTo.orderNumber}` : t('shop.newOrder'),
    detail: [shop?.customerName, model ? lt(catalogueTitle(model), locale) : lt(product.name, locale)].filter(Boolean).join(' · '),
    value: { fabricId, extra, clientFab, cfDesc, cfMeters, chosen, texts, qty, profileId, payment, notes, delivery, address, city, fittingAt, dueAt, advance: adv.amount, advCurrency: adv.currency, advRate: adv.rate, agreed, atelier, make, group },
    view: step, stamp: JSON.stringify([initial ?? null, editing?.quantity ?? null, editing?.price ?? null]),
    restore: (d, at) => {
      setExtra(d.extra); setClientFab(d.clientFab); setCfDesc(d.cfDesc); setCfMeters(d.cfMeters);
      setFabricId([...fabricList, ...d.extra, ...(d.clientFab ? [d.clientFab] : [])].some((f) => f.id === d.fabricId) ? d.fabricId : '');
      // a choice withdrawn since then falls back to what the form opened with
      setChosen((c) => Object.fromEntries(options.map((o) => { const ok = (d.chosen[o.id] ?? []).filter((id) => o.values.some((v) => v.id === id)); return [o.id, ok.length || (o.input_type === 'multi' && d.chosen[o.id]) ? ok : c[o.id] ?? []]; })));
      setTexts(d.texts); setQty(d.qty); setPayment((p) => (shop?.payments.includes(d.payment) ? d.payment : p)); setNotes(d.notes); setDelivery(d.delivery); setAddress(d.address); setCity(d.city);
      // measurements taken in between come with the page's address and win over the draft
      const asked = new URLSearchParams(location.search).get('profile');
      setProfileId((p) => (!(asked && asked === p) && shop?.profiles.some((x) => x.id === d.profileId) ? d.profileId : p));
      setFittingAt(d.fittingAt); setDueAt(d.dueAt); setAdv({ amount: d.advance, currency: d.advCurrency ?? 'MAD', rate: d.advRate ?? '' }); setAgreed(d.agreed); setAtelier(d.atelier); setMake(d.make); setGroup(d.group);
      setStep(at && steps.includes(at) ? at : 'fabric');
    },
  });
  // the server could not be reached: nothing is lost, and the message says to check before sending again
  const cut = (e: unknown) => { setPlacing(false); setRefBusy(false); unstable_rethrow(e); return { error: t('draft.orderNotSent') }; };
  const refCut = (e: unknown) => { setRefBusy(false); unstable_rethrow(e); return { error: t('draft.notSent'), id: undefined, sku: undefined }; };
  const [again, setAgain] = useState(0);   // internet is back: ask for the price again
  useEffect(() => { const on = () => setAgain((n) => n + 1); window.addEventListener('online', on); return () => window.removeEventListener('online', on); }, []);
  const typedRef = fq.trim().replace(/\s+/g, ' ').toUpperCase();
  const exactRef = typedRef ? fabrics.find((f) => f.sku.toUpperCase() === typedRef) : undefined;
  const [refBusy, setRefBusy] = useState(false);
  const [refErr, setRefErr] = useState<string | null>(null);
  async function applyTypedRef() {
    if (!shop || !typedRef) return;
    if (exactRef) { if (exactRef.available) setFabricId(exactRef.id); return; }
    setRefBusy(true); setRefErr(null);
    const r = await ensureFabricRefAction(locale, typedRef, product.id).catch(refCut);
    setRefBusy(false);
    if (r.error || !r.id) { setRefErr(r.error ?? t('common.error')); return; }
    const sku = r.sku ?? typedRef;
    setExtra((x) => [...x, { id: r.id!, sku, name: { fr: sku, en: sku, ar: sku }, composition: '', weight_gsm: null, color_name: {}, color_hex: null, texture: null, pattern: null, season: null, supplier_id: null, price_supplement: 0, image_path: null, image_url: null, available: true, active: true, is_demo: false, sort: 1000 } as Fabric]);
    setFabricId(r.id);
  }
  async function toggleClientFabric(on: boolean) {
    setRefErr(null);
    if (!on) { setClientFab(null); setFabricId(''); return; }
    setRefBusy(true);
    const r = await ensureFabricRefAction(locale, CLIENT_FABRIC_SKU, product.id).catch(refCut);
    setRefBusy(false);
    if (r.error || !r.id) { setRefErr(r.error ?? t('common.error')); return; }
    setClientFab(clientFabric(r.id));
    setFabricId(r.id);
  }
  const cfMetersNum = cfMeters.trim() ? Number(cfMeters.replace(',', '.')) : null;
  const cfInvalid = !!clientFab && (!cfDesc.trim() || (cfMetersNum != null && !(cfMetersNum > 0 && cfMetersNum <= 99)));
  const selections: Selections = useMemo(() => ({ values: Object.values(chosen).flat(), texts: Object.fromEntries(Object.entries(texts).filter(([, v]) => v.trim())) }), [chosen, texts]);

  useEffect(() => {
    const sb = supabaseBrowser();
    if (!sb || !fabricId) return;
    let live = true;
    setBusy(true);
    const h = setTimeout(async () => {
      const { data, error } = await sb.rpc('price_quote', { p_product: product.id, p_fabric: fabricId, p_selections: selections });
      if (!live) return;
      setBusy(false);
      if (error) { const k = errorKey(error.message); setQErr(t(`err.${k.key}` as TKey, { detail: k.detail ?? '' })); setQuote(null); }
      else { setQErr(null); setQuote(data as Quote); }
    }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [fabricId, selections, product.id, again]); // eslint-disable-line react-hooks/exhaustive-deps

  const fabric = clientFab && clientFab.id === fabricId ? clientFab : fabrics.find((f) => f.id === fabricId);
  const code = (optCode: string) => { const o = options.find((x) => x.code === optCode); const id = o && chosen[o.id]?.[0]; return o?.values.find((v) => v.id === id)?.code; };
  const style: GarmentStyle = { lapel: code('lapel'), closure: modelClosure(product.slug), buttons: code('jacket_buttons'), pockets: code('pockets'), trouser_fit: code('trouser_fit'), trouser_hem: code('trouser_hem'), collar: code('collar'), lining: code('lining') };

  function pick(o: OptionWithValues, valueId: string) {
    setChosen((c) => {
      if (o.input_type === 'multi') { const cur = c[o.id] ?? []; return { ...c, [o.id]: cur.includes(valueId) ? cur.filter((x) => x !== valueId) : [...cur, valueId] }; }
      return { ...c, [o.id]: [valueId] };
    });
  }
  function addToBag() {
    if (!quote) return;
    bag.add({ product_id: product.id, product_slug: product.slug, fabric_id: fabricId, selections, quantity: qty });
    setMsg(t('config.added'));
    router.push(`/${locale}/bag`);
  }
  async function placeShopOrder() {
    if (!shop || !quote || !profileId || (!payment && !shop.addTo && !shop.edit) || needPrice) return;
    setPlacing(true); setMsg(null);
    if (cfInvalid) { setPlacing(false); setStep('fabric'); setMsg(t('cfab.needDesc')); return; }
    const piece = { product_id: product.id, fabric_id: fabricId, selections, quantity: qty, measurement_profile_id: profileId, agreed_price: agreedNum, catalogue: model?.key ?? null };
    const cf = clientFab ? { description: cfDesc.trim().slice(0, 200), meters: cfMetersNum } : null;
    if (shop.edit) {
      const e = await updateOrderPieceAction({ locale, orderId: shop.edit.orderId, itemId: shop.edit.itemId, item: piece, clientFabric: cf }).catch((x) => ({ ...cut(x), measures: undefined, noNumber: undefined }));
      setPlacing(false);
      if (e.error) { setMsg(e.error); return; }
      draft.clear(); startNavProgress(); router.push(`/${locale}/admin/orders/${shop.edit.orderId}?edited=${e.measures === 'updated' ? 'updated' : 'kept'}${e.noNumber ? '&nonum=1' : ''}`);
      return;
    }
    if (shop.addTo) {
      const a = await addOrderPieceAction({ locale, orderId: shop.addTo.orderId, item: piece, clientFabric: cf }).catch((x) => ({ ...cut(x), noNumber: undefined }));
      setPlacing(false);
      if (a.error) { setMsg(a.error); return; }
      draft.clear(); startNavProgress(); router.push(`/${locale}/admin/orders/${shop.addTo.orderId}?added=1${a.noNumber ? '&nonum=1' : ''}`);
      return;
    }
    const r = await staffPlaceOrderAction({ locale, customerId: shop.customerId, item: piece, payment, notes, delivery, address, city, fittingAt, dueAt, advance: payInput(adv).amount, advanceCurrency: adv.currency, advanceRate: payInput(adv).rate, atelier, make,
      clientFabric: cf, group }).catch((x) => ({ ...cut(x), orderId: undefined, waSent: undefined, noNumber: undefined }));
    setPlacing(false);
    if (r.error) { setMsg(r.error); return; }
    draft.clear(); startNavProgress(); router.push(`/${locale}/admin/orders/${r.orderId}?new=1${r.waSent ? '&wa=1' : ''}${r.noNumber ? '&nonum=1' : ''}`);
  }
  async function saveDesign() {
    const sb = supabaseBrowser();
    if (!sb) return;
    if (!signedIn) { router.push(`/${locale}/login?next=/${locale}/customize/${product.slug}`); return; }
    const { data: { user } } = await sb.auth.getUser();
    const { error } = await sb.from('designs').insert({ user_id: user!.id, product_id: product.id, fabric_id: fabricId, selections, name: `${lt(product.name, locale)} · ${fabric ? lt(fabric.name, locale) : ''}`.slice(0, 120) });
    setMsg(error ? t('common.error') : t('config.designSaved'));
  }
  const idx = steps.indexOf(step);
  const partOptions = options.filter((o) => o.part === step);

  return (
    <div className="grid lg:grid-cols-[1.1fr_1fr] gap-10 lg:gap-14">
      <div className="lg:sticky lg:top-24 self-start relative bg-[#EFEBE3] rounded-[10px] overflow-hidden">
        {(photo || model) && view === 'photo'
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={model ? cataloguePhoto(model, 'half') : imageSrc(photo)} alt={model ? lt(catalogueTitle(model), locale) : lt(photo.alt, locale) || lt(product.name, locale)} className={`w-full max-h-[78vh] fade-in ${model ? 'object-contain bg-white' : 'object-cover object-top'}`} />
          : <GarmentArt parts={product.parts} gender={product.gender} color={fabric?.color_hex} texture={fabricTexture(fabric)} check={isCheck(fabric)} style={style} className="w-full max-h-[78vh]" title={t('config.preview')} />}
        {(photo || model) && (
          <div className="absolute top-3 start-3 flex rounded-full bg-white/90 backdrop-blur p-0.5 text-[11px] shadow-sm" role="tablist">
            {(['photo', 'drawing'] as const).map((k) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`px-3 py-1.5 rounded-full transition ${view === k ? 'bg-ink text-ivory' : 'text-stone hover:text-ink'}`}>{t(k === 'photo' ? 'config.viewPhoto' : 'config.viewDrawing')}</button>)}
          </div>
        )}
        {fabric && (
          <div className="absolute bottom-3 inset-x-3 flex items-center gap-3 rounded-lg bg-ink/80 backdrop-blur text-ivory px-3 py-2 text-xs">
            <span className="min-w-0"><span className="block text-[10px] uppercase tracking-[0.16em] text-gold-soft">{t('config.chosenFabric')}</span><span className="block truncate">{clientFab && fabric.id === clientFab.id ? <>{t('cfab.label')}{cfDesc.trim() && ` · ${cfDesc.trim()}`}</> : <><span className="font-semibold tracking-[0.06em]" dir="ltr">{fabric.sku}</span> · {lt(fabric.name, locale)}</>}</span></span>
          </div>
        )}
      </div>
      <div>
        <DraftNotice locale={locale} at={draft.restoredAt} onDiscard={draft.discard} />
        <nav className="flex gap-1 overflow-x-auto border-b hairline" aria-label={t('config.title')}>
          {steps.map((s, i) => (
            <button key={s} type="button" onClick={() => setStep(s)} className={`px-3 py-3 text-xs uppercase tracking-widest whitespace-nowrap border-b-2 -mb-px rtl:tracking-normal rtl:text-sm ${s === step ? 'border-ink' : 'border-transparent text-stone hover:text-ink'}`} aria-current={s === step ? 'step' : undefined}>
              <span className="text-gold me-1">{i + 1}</span>{t(STEP_KEYS[s])}
            </button>
          ))}
        </nav>

        <div className="py-8 min-h-[340px]">
          {step === 'fabric' && model && (
            <div className="mb-4 flex items-center gap-4 rounded-lg border hairline bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cataloguePhoto(model, 'fabric')} alt="" className="w-20 h-20 object-cover rounded-lg shrink-0" />
              <span className="min-w-0"><span className="block text-sm font-medium">{t('cat.fabric')}</span><span className="block text-xs text-stone mt-0.5">{t('cat.fabricRef')}</span></span>
            </div>
          )}
          {step === 'fabric' && shop && (
            <div className={`mb-4 rounded-lg border p-4 ${clientFab ? 'border-gold bg-gold/10' : 'border-line bg-white'}`}>
              <label className="flex items-start gap-3 cursor-pointer">
                <input type="checkbox" className="accent-[#B69A6A] w-4 h-4 mt-0.5" checked={!!clientFab} disabled={refBusy} onChange={(e) => void toggleClientFabric(e.target.checked)} />
                <span className="min-w-0"><span className="block text-sm font-medium">{t('cfab.toggle')}</span><span className="block text-xs text-stone mt-0.5">{t('cfab.toggleHint')}</span></span>
              </label>
              {clientFab && (
                <div className="grid sm:grid-cols-[minmax(0,1fr)_10rem] gap-3 mt-4">
                  <div><label className="label" htmlFor="cf-desc">{t('cfab.desc')}</label><input id="cf-desc" className="field" maxLength={200} value={cfDesc} onChange={(e) => setCfDesc(e.target.value)} placeholder={t('cfab.descPh')} aria-invalid={!cfDesc.trim() || undefined} /></div>
                  <div><label className="label" htmlFor="cf-m">{t('cfab.meters')}</label><input id="cf-m" inputMode="decimal" className="field" value={cfMeters} onChange={(e) => setCfMeters(e.target.value.replace(/[^\d.,]/g, '').slice(0, 5))} placeholder={t('cfab.metersPh')} /></div>
                </div>
              )}
            </div>
          )}
          {step === 'fabric' && !clientFab && (
            <div>
              <label className="label" htmlFor="fab-q">{shop ? t('fab.refLabel') : t('fab.pick')}</label>
              <input id="fab-q" type="search" autoComplete="off" className={`field !min-h-11 ${shop ? 'uppercase tracking-[0.06em] placeholder:normal-case placeholder:tracking-normal' : ''}`} value={fq} onChange={(e) => { setFq(e.target.value); setRefErr(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void applyTypedRef(); } }} placeholder={shop ? t('fab.refPh') : t('fab.searchPh')} aria-describedby={shop ? 'fab-h' : undefined} />
              {shop && <p id="fab-h" className="text-xs text-stone mt-1.5 mb-3">{t('fab.refHint')}</p>}
              {refErr && <p className="text-sm text-danger mb-3" role="alert">{refErr}</p>}
              {shop && typedRef && !exactRef && (
                <button type="button" onClick={() => void applyTypedRef()} disabled={refBusy} className="w-full mb-3 flex items-center gap-2 rounded-lg border border-gold bg-gold/10 px-4 py-3 text-sm text-start hover:bg-gold/20 transition disabled:opacity-50">
                  <span className="text-gold-dark text-lg leading-none">+</span><span className="min-w-0 truncate">{refBusy ? t('common.saving') : t('fab.useNew', { ref: typedRef })}</span>
                </button>
              )}
              <ul className={`border hairline rounded-lg divide-y divide-line max-h-[420px] overflow-y-auto bg-white ${shop ? '' : 'mt-3'} ${shownFabrics.length === 0 && shop && typedRef ? 'hidden' : ''}`} role="radiogroup" aria-label={t('config.stepFabric')}>
                {shownFabrics.map((f) => (
                  <li key={f.id}>
                    <button type="button" role="radio" aria-checked={f.id === fabricId} disabled={!f.available} onClick={() => setFabricId(f.id)}
                      className={`w-full grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto] gap-3 items-center px-4 py-3 text-start transition ${f.id === fabricId ? 'bg-ink text-ivory' : 'hover:bg-[#F3EEE6]'} disabled:opacity-40`}>
                      <span className="font-semibold tracking-[0.06em] text-sm truncate" dir="ltr">{f.sku}</span>
                      <span className="min-w-0 text-sm"><span className="block truncate">{lt(f.name, locale)}</span><span className={`block truncate text-xs ${f.id === fabricId ? 'text-ivory/70' : 'text-stone'}`}>{f.composition}{f.weight_gsm ? ` · ${f.weight_gsm} g/m²` : ''}</span></span>
                      <span className="text-xs whitespace-nowrap">{!f.available ? t('catalog.unavailable') : shopPrice ? '' : Number(f.price_supplement) > 0 ? `+${formatMoney(f.price_supplement, locale)}` : t('config.included')}</span>
                    </button>
                  </li>
                ))}
                {shownFabrics.length === 0 && !(shop && typedRef) && <li className="px-4 py-6 text-sm text-stone text-center">{t('fab.noMatch')}</li>}
              </ul>
            </div>
          )}
          {partOptions.map((o) => (
            <fieldset key={o.id} className="mb-8">
              <legend className="label">{lt(o.name, locale)}{!o.required && ` · ${t('common.optional')}`}</legend>
              {o.input_type === 'text' ? (
                <div>
                  <input className="field max-w-xs uppercase tracking-[0.3em]" maxLength={o.max_length ?? 20} value={texts[o.code] ?? ''} onChange={(e) => setTexts((x) => ({ ...x, [o.code]: e.target.value.toUpperCase() }))} aria-describedby={`h-${o.code}`} />
                  <p id={`h-${o.code}`} className="text-xs text-stone mt-2">{t('config.monogramHint', { n: o.max_length ?? 4 })}{!shopPrice && Number(o.price_supplement) > 0 && ` · +${formatMoney(o.price_supplement, locale)}`}</p>
                </div>
              ) : hasOptionArt(o.code) ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" role={o.input_type === 'single' ? 'radiogroup' : 'group'}>
                  {o.values.map((v) => {
                    const on = chosen[o.id]?.includes(v.id);
                    return (
                      <button key={v.id} type="button" role={o.input_type === 'single' ? 'radio' : 'checkbox'} aria-checked={on} onClick={() => pick(o, v.id)}
                        className={`flex flex-col items-center gap-1.5 p-2 pb-2.5 border text-center transition ${on ? 'border-ink bg-white ring-1 ring-ink' : 'hairline bg-white/60 hover:border-stone'}`}>
                        <OptionArt option={o.code} value={v.code} color={fabric?.color_hex} className={`w-full max-w-[84px] aspect-square ${on ? 'text-ink' : 'text-stone'}`} />
                        <span className="text-[12px] leading-tight">{lt(v.name, locale)}</span>
                        {!shopPrice && Number(v.price_supplement) > 0 && <span className="text-[11px] text-gold-dark">+{formatMoney(v.price_supplement, locale)}</span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2" role={o.input_type === 'single' ? 'radiogroup' : 'group'}>
                  {o.values.map((v) => {
                    const on = chosen[o.id]?.includes(v.id);
                    return (
                      <button key={v.id} type="button" role={o.input_type === 'single' ? 'radio' : 'checkbox'} aria-checked={on} onClick={() => pick(o, v.id)}
                        className={`px-4 py-2.5 border text-sm min-h-11 ${on ? 'bg-ink text-ivory border-ink' : 'hairline bg-white hover:border-stone'}`}>
                        {lt(v.name, locale)}{!shopPrice && Number(v.price_supplement) > 0 && <span className={`ms-2 text-xs ${on ? 'text-gold' : 'text-stone'}`}>+{formatMoney(v.price_supplement, locale)}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>
          ))}
          {step === 'summary' && quote && (
            <div>
              <ul className="divide-y hairline border-y hairline text-sm">
                <li className="py-3 flex justify-between gap-4"><span>{t('config.fabric')}: {fabric && lt(fabric.name, locale)}</span>{!shopPrice && <span className="num">{Number(quote.fabric_supplement) ? formatMoney(quote.fabric_supplement, locale) : t('config.included')}</span>}</li>
                {quote.options.filter((l) => !(model && catalogueSetsButtons(model) && l.option_code === 'jacket_buttons')).map((l) => <li key={l.option_code} className="py-3 flex justify-between gap-4"><span><span className="text-stone">{lt(l.option_name, locale)}:</span> {l.text_value ?? lt(l.value_name, locale)}</span>{!shopPrice && <span className="num">{Number(l.price_supplement) ? formatMoney(l.price_supplement, locale) : '—'}</span>}</li>)}
              </ul>
              <label className="label mt-6" htmlFor="qty">{t('common.quantity')}</label>
              <input id="qty" type="number" min={1} max={20} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} className="field w-28" />
              {shopPrice && (
                <div className="mt-5">
                  <label className="label" htmlFor="shop-price">{qty > 1 ? t('price.agreedEach') : t('price.agreed')} *</label>
                  <input id="shop-price" required inputMode="decimal" className="field max-w-[220px]" value={agreed} onChange={(e) => setAgreed(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0" aria-describedby="shop-price-h" aria-invalid={needPrice || undefined} />
                  <p id="shop-price-h" className="text-xs text-stone mt-1">{t('price.typeHint')}</p>
                </div>
              )}
              {shop && (
                <div className="mt-6 space-y-4">
                  <div>
                    <label className="label" htmlFor="shop-profile">{t('shop.profileFor')}</label>
                    {shop.profiles.length ? (
                      <select id="shop-profile" className="field" value={profileId} onChange={(e) => setProfileId(e.target.value)}>{shop.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                    ) : (
                      <p className="text-sm text-gold-dark">{t('shop.noProfile', { gender: t(`common.${product.gender}`) })} <a className="link-u" href={shop.newProfileHref}>{t('shop.newProfile')}</a></p>
                    )}
                  </div>
                  {shop.addTo || shop.edit ? <p className="text-sm text-stone bg-[#F3EEE6] rounded-lg px-4 py-3">{shop.edit ? t('edit.pieceLead') : t('piece.addLead')}</p> : <>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {([['atelier', ATELIERS, atelier, setAtelier], ['make', MAKES, make, setMake]] as const).map(([k, codes, val, set]) => (
                      <fieldset key={k}>
                        <legend className="label">{t(`work.${k}`)}</legend>
                        <div className="flex gap-2">{codes.map((c) => <button key={c} type="button" aria-pressed={val === c} onClick={() => set(c)} className={`flex-1 px-3 py-2.5 border rounded-lg text-sm ${val === c ? 'bg-ink text-ivory border-ink' : 'hairline bg-white hover:border-gold'}`}>{t(`work.${c}`)}</button>)}</div>
                      </fieldset>
                    ))}
                  </div>
                  <div>
                    <label className="label" htmlFor="shop-pay">{t('shop.payment')}</label>
                    <select id="shop-pay" className="field" value={payment} onChange={(e) => setPayment(e.target.value)}>{shop.payments.map((c) => <option key={c} value={c}>{t(`payment.${c}` as TKey)}</option>)}</select>
                  </div>
                  <fieldset>
                    <legend className="label">{t('shop.handover')}</legend>
                    <div className="flex gap-2">{(['pickup', 'delivery'] as const).map((d) => <button key={d} type="button" aria-pressed={delivery === d} onClick={() => setDelivery(d)} className={`px-4 py-2.5 border text-sm ${delivery === d ? 'bg-ink text-ivory border-ink' : 'hairline bg-white'}`}>{t(`shop.${d}`)}</button>)}</div>
                    {delivery === 'delivery' && <div className="grid sm:grid-cols-[2fr_1fr] gap-3 mt-3">
                      <div><label className="label" htmlFor="shop-addr">{t('shop.address')}</label><input id="shop-addr" className="field" maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} /></div>
                      <div><label className="label" htmlFor="shop-city">{t('shop.city')}</label><input id="shop-city" className="field" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} /></div>
                    </div>}
                  </fieldset>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div><label className="label" htmlFor="shop-fit">{t('shop.fittingAt')}</label><input id="shop-fit" type="datetime-local" className="field" value={fittingAt} onChange={(e) => setFittingAt(e.target.value)} /></div>
                    <div><label className="label" htmlFor="shop-due">{t('shop.dueAt')}</label><input id="shop-due" type="datetime-local" className="field" value={dueAt} min={fittingAt || undefined} onChange={(e) => setDueAt(e.target.value)} /></div>
                  </div>
                  <div>
                    <div className="max-w-xs"><PayAmount id="shop-adv" locale={locale} label={t('shop.advance')} rates={shop.rates ?? {}} value={adv} onChange={setAdv} room={orderTotal} /></div>
                    <p className="text-xs text-stone mt-1">{t('shop.advanceHint')}{quote && !needPrice && ` · ${t('account.remaining')} : ${formatMoney(Math.max(0, (orderTotal ?? 0) - payMad(adv, orderTotal)), locale)}`}</p>
                  </div>
                  <div>
                    <label className="label" htmlFor="shop-notes">{t('shop.orderNotes')}</label>
                    <textarea id="shop-notes" className="field min-h-20" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </div>
                  <div>
                    <label className="label" htmlFor="shop-group">{t('piece.groupNew')}</label>
                    <input id="shop-group" className="field" maxLength={80} list="shop-groups" value={group} onChange={(e) => setGroup(e.target.value)} placeholder={t('piece.groupPh')} aria-describedby="shop-group-h" />
                    {!!shop.groups?.length && <datalist id="shop-groups">{shop.groups.map((g) => <option key={g} value={g} />)}</datalist>}
                    <p id="shop-group-h" className="text-xs text-stone mt-1">{t('piece.groupNewHint')}</p>
                  </div>
                  </>}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-ink pt-6">
          <div className="flex items-baseline justify-between gap-4">
            <span className="label !mb-0">{t('config.summary')}</span>
            <span className="font-serif text-4xl" aria-live="polite">{shopPrice ? (agreedNum !== null ? formatMoney(agreedNum * qty, locale) : '—') : busy && !quote ? t('config.quoting') : quote ? formatMoney(quote.unit_price * (step === 'summary' ? qty : 1), locale, quote.currency) : '—'}</span>
          </div>
          {quote && !shopPrice && <p className="text-xs text-stone mt-2">{t('config.base')} {formatMoney(quote.base_price, locale)} · {t('config.fabric')} {formatMoney(quote.fabric_supplement, locale)} · {t('config.options')} {formatMoney(quote.options_supplement, locale)}</p>}
          {!shopPrice && <p className="text-xs text-stone mt-1">{t('config.priceServer')}</p>}
          {needPrice && step === 'summary' && <p className="text-sm text-gold-dark mt-3"><label htmlFor="shop-price" className="link-u cursor-pointer">{t('price.typeFirst')}</label></p>}
          {qErr && <p className="text-sm text-danger mt-3" role="alert">{qErr}</p>}
          {shop && clientFab && !cfDesc.trim() && <p className="text-sm text-gold-dark mt-3"><button type="button" className="link-u" onClick={() => setStep('fabric')}>{t('cfab.needDesc')}</button></p>}
          {shop && !fabricId && <p className="text-sm text-gold-dark mt-3"><button type="button" className="link-u" onClick={() => setStep('fabric')}>{t('fab.pick')}</button></p>}
          {!supabaseBrowser() && <p className="text-sm text-gold-dark mt-3">{t('common.notConfigured')}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            {idx > 0 && <button type="button" className="btn btn-ghost" onClick={() => setStep(steps[idx - 1])}>{t('common.previous')}</button>}
            {step !== 'summary'
              ? <button type="button" className="btn btn-primary flex-1" onClick={() => setStep(steps[idx + 1])}>{t('common.next')}</button>
              : shop
                ? shop.edit
                  ? <button type="button" className="btn btn-primary flex-1" disabled={!quote || !profileId || placing || cfInvalid || needPrice} onClick={placeShopOrder}>{placing ? t('common.saving') : t('edit.save')}</button>
                  : shop.addTo
                  ? <button type="button" className="btn btn-primary flex-1" disabled={!quote || !profileId || placing || cfInvalid || needPrice} onClick={placeShopOrder}>{placing ? t('common.saving') : t('piece.addTo', { order: shop.addTo.orderNumber })}</button>
                  : <button type="button" className="btn btn-primary flex-1" disabled={!quote || !profileId || !payment || !atelier || !make || payIncomplete(adv) || placing || cfInvalid || needPrice || (delivery === 'delivery' && (!address.trim() || !city.trim()))} onClick={placeShopOrder}>{placing ? t('common.saving') : t('shop.placeOrder')}</button>
                : <button type="button" className="btn btn-primary flex-1" disabled={!quote} onClick={addToBag}>{t('config.addToBag')}</button>}
            {!shop && <button type="button" className="btn btn-ghost" disabled={!quote} onClick={saveDesign}>{t('config.saveDesign')}</button>}
          </div>
          {shop && step === 'summary' && !profileId && <p className="text-sm mt-3 text-danger" role="alert">{t('shop.blockNoProfile', { gender: t(`common.${product.gender}`) })} <a className="link-u text-ink" href={`/${locale}/admin/customers/${shop.customerId}/order${shop.edit ? `?edit=${shop.edit.itemId}` : shop.addTo ? `?add=${shop.addTo.orderId}` : ''}`}>{t('shop.otherModel')}</a> · <a className="link-u text-ink" href={shop.newProfileHref}>{t('shop.newProfile')}</a></p>}
          {msg && <p className="text-sm mt-3 text-danger" role="status">{msg}{shop && profileId && /mesure|measure|قياس/i.test(msg) && <> <a className="link-u text-ink" href={`/${locale}/admin/customers/${shop.customerId}/measurements/${profileId}`}>{t('shop.editMeasurements')} →</a></>}</p>}
        </div>
      </div>
    </div>
  );
}
