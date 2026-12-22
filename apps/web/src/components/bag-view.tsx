'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { BagItem, Fabric, Gender, LText, Locale, Part, Quote } from '@ct/shared';
import { errorKey, formatMoney, lt, makeT, type TKey } from '@ct/shared';
import { supabaseBrowser } from '@/lib/supabase/client';
import { bag, useBag } from '@/lib/bag';
import { GarmentArt } from './garment-art';
import { fabricTexture, isCheck } from './ui';

interface ProductLite { id: string; slug: string; name: LText; gender: Gender; parts: Part[]; is_demo: boolean }
interface ProfileLite { id: string; name: string; gender: Gender }
export interface Line { item: BagItem; product?: ProductLite; fabric?: Fabric; quote?: Quote; error?: string; missing?: string[] }

/** Loads names, live prices and measurement completeness for every bag line. Shared by bag and checkout. */
export function useBagLines(locale: Locale, signedIn: boolean) {
  const items = useBag();
  const t = makeT(locale);
  const [lines, setLines] = useState<Line[]>([]);
  const [profiles, setProfiles] = useState<ProfileLite[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const sb = supabaseBrowser();
    if (!sb) { setLoading(false); return; }
    let live = true;
    (async () => {
      const pids = [...new Set(items.map((i) => i.product_id))], fids = [...new Set(items.map((i) => i.fabric_id))];
      const [{ data: prods }, { data: fabs }, profRes] = await Promise.all([
        pids.length ? sb.from('products').select('id,slug,name,gender,parts,is_demo').in('id', pids) : Promise.resolve({ data: [] }),
        fids.length ? sb.from('fabrics').select('*').in('id', fids) : Promise.resolve({ data: [] }),
        signedIn ? sb.from('measurement_profiles').select('id,name,gender').order('created_at') : Promise.resolve({ data: [] }),
      ]);
      const out: Line[] = await Promise.all(items.map(async (item) => {
        const product = (prods as ProductLite[] | null)?.find((p) => p.id === item.product_id);
        const fabric = (fabs as Fabric[] | null)?.find((f) => f.id === item.fabric_id);
        const { data, error } = await sb.rpc('price_quote', { p_product: item.product_id, p_fabric: item.fabric_id, p_selections: item.selections });
        let missing: string[] | undefined;
        if (signedIn && item.measurement_profile_id) {
          const [{ data: req }, { data: vals }] = await Promise.all([sb.rpc('required_measurements', { p_product: item.product_id }), sb.from('measurement_values').select('definition_code').eq('profile_id', item.measurement_profile_id)]);
          const have = new Set((vals ?? []).map((v: { definition_code: string }) => v.definition_code));
          missing = ((req ?? []) as { code: string; name: LText; required?: boolean }[]).filter((d) => d.required !== false && !have.has(d.code)).map((d) => lt(d.name, locale));
        }
        const k = error ? errorKey(error.message) : null;
        return { item, product, fabric, quote: data as Quote | undefined, error: k ? t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) : undefined, missing };
      }));
      if (live) { setLines(out); setProfiles((profRes.data ?? []) as ProfileLite[]); setLoading(false); }
    })();
    return () => { live = false; };
  }, [items, signedIn]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = lines.reduce((s, l) => s + (l.quote ? l.quote.unit_price * l.item.quantity : 0), 0);
  const ready = lines.length > 0 && lines.every((l) => l.quote && !l.error && l.item.measurement_profile_id && l.missing && l.missing.length === 0);
  return { items, lines, profiles, loading, total, ready };
}

export function BagView({ locale, signedIn }: { locale: Locale; signedIn: boolean }) {
  const t = makeT(locale);
  const { items, lines, profiles, loading, total, ready } = useBagLines(locale, signedIn);
  if (!items.length) return <div className="py-20 text-center"><p className="text-stone">{t('bag.empty')}</p><Link href={`/${locale}/collections/men`} className="btn btn-primary mt-6">{t('home.heroCta')}</Link></div>;
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-10">
      <ul className="space-y-5">
        {lines.map(({ item, product, fabric, quote, error, missing }) => (
          <li key={item.key} className="card p-5 grid sm:grid-cols-[120px_1fr] gap-5">
            <div className="bg-[#EFEBE3]">{product && <GarmentArt parts={product.parts} gender={product.gender} color={fabric?.color_hex} texture={fabricTexture(fabric)} check={isCheck(fabric)} className="w-full" />}</div>
            <div className="min-w-0">
              <div className="flex justify-between gap-4"><h2 className="font-serif text-2xl">{product ? lt(product.name, locale) : '…'}</h2><span className="num">{quote ? formatMoney(quote.unit_price * item.quantity, locale) : '—'}</span></div>
              <p className="text-sm text-stone">{fabric && lt(fabric.name, locale)} · {item.quantity} × {quote ? formatMoney(quote.unit_price, locale) : '—'}</p>
              {error && <p className="text-sm text-danger mt-2" role="alert">{error}</p>}
              <div className="mt-4">
                <label className="label" htmlFor={`mp-${item.key}`}>{t('bag.measurementsFor')}</label>
                {signedIn ? (
                  <div className="flex flex-wrap gap-3 items-center">
                    <select id={`mp-${item.key}`} className="field max-w-xs" value={item.measurement_profile_id ?? ''} onChange={(e) => bag.update(item.key, { measurement_profile_id: e.target.value || undefined })}>
                      <option value="">{t('measure.selectPh')}</option>
                      {profiles.filter((p) => !product || p.gender === product.gender).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <Link className="text-sm underline" href={`/${locale}/account/measurements/new?gender=${product?.gender ?? 'men'}&parts=${product?.parts.join(',') ?? ''}&next=/${locale}/bag`}>{t('measure.newProfile')}</Link>
                  </div>
                ) : <p className="text-sm"><Link className="underline" href={`/${locale}/login?next=/${locale}/bag`}>{t('nav.signIn')}</Link></p>}
                {missing && missing.length > 0 && item.measurement_profile_id && (
                  <p className="text-sm text-gold-dark mt-2">{t('measure.missing', { n: missing.length })} <Link className="underline" href={`/${locale}/account/measurements/${item.measurement_profile_id}?parts=${product?.parts.join(',')}&next=/${locale}/bag`}>{t('common.continue')}</Link></p>
                )}
              </div>
              <div className="flex items-center gap-4 mt-4 text-sm">
                <label className="flex items-center gap-2">{t('common.quantity')}<input type="number" min={1} max={20} value={item.quantity} onChange={(e) => bag.update(item.key, { quantity: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} className="field w-20 !min-h-9 !py-1" /></label>
                {product && <Link className="underline" href={`/${locale}/products/${product.slug}`}>{t('common.view')}</Link>}
                <button type="button" className="underline text-danger" onClick={() => bag.remove(item.key)}>{t('bag.remove')}</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <aside className="lg:sticky lg:top-24 self-start card p-6">
        <div className="flex justify-between items-baseline"><span className="label !mb-0">{t('common.total')}</span><span className="font-serif text-3xl">{loading ? '…' : formatMoney(total, locale)}</span></div>
        <p className="text-xs text-stone mt-2">{t('bag.priceUpdated')}</p>
        {!ready && signedIn && !loading && <p className="text-sm text-gold-dark mt-4">{t('bag.needMeasurements')}</p>}
        <Link href={`/${locale}/checkout`} className="btn btn-primary w-full mt-6" aria-disabled={!ready}>{t('bag.checkout')}</Link>
        {!signedIn && <p className="text-sm mt-3"><Link className="underline" href={`/${locale}/login?next=/${locale}/bag`}>{t('checkout.signInFirst')}</Link></p>}
      </aside>
    </div>
  );
}
