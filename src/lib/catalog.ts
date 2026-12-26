import 'server-only';
import type { Category, CustomizationOption, CustomizationValue, Fabric, FxRates, Gender, MeasurementDefinition, PaymentMethodSetting, Product, ProductImage } from '@ct/shared';
import { supabaseServer } from './supabase/server';

export async function getCategories(gender?: Gender): Promise<Category[]> {
  const sb = await supabaseServer(); if (!sb) return [];
  let q = sb.from('categories').select('*').eq('active', true).order('sort');
  if (gender) q = q.eq('gender', gender);
  const { data } = await q; return (data ?? []) as Category[];
}
export type ProductCard = Product & { images: ProductImage[]; category: Pick<Category, 'slug' | 'name'> | null };
export async function getProducts(opts: { gender?: Gender; category?: string; featured?: boolean } = {}): Promise<ProductCard[]> {
  const sb = await supabaseServer(); if (!sb) return [];
  let q = sb.from('products').select('*, images:product_images(*), category:categories!inner(slug,name)').eq('active', true).order('sort');
  if (opts.gender) q = q.eq('gender', opts.gender);
  if (opts.category) q = q.eq('category.slug', opts.category);
  if (opts.featured) q = q.eq('featured', true);
  const { data } = await q; return (data ?? []) as ProductCard[];
}
export type OptionWithValues = CustomizationOption & { values: CustomizationValue[] };
export interface ProductDetail { product: ProductCard; fabrics: Fabric[]; options: OptionWithValues[]; measurements: MeasurementDefinition[] }
export async function getProduct(slug: string): Promise<ProductDetail | null> {
  const sb = await supabaseServer(); if (!sb) return null;
  const { data: product } = await sb.from('products').select('*, images:product_images(*), category:categories(slug,name)').eq('slug', slug).eq('active', true).maybeSingle();
  if (!product) return null;
  const [{ data: links }, { data: pco }, { data: req }] = await Promise.all([
    sb.from('product_fabrics').select('fabric_id').eq('product_id', product.id),
    sb.from('product_customization_options').select('sort, option:customization_options(*, values:customization_values(*))').eq('product_id', product.id).order('sort'),
    sb.rpc('required_measurements', { p_product: product.id }),
  ]);
  let fq = sb.from('fabrics').select('*').eq('active', true).order('sort');
  if (links && links.length) fq = fq.in('id', links.map((l) => l.fabric_id));
  const { data: fabrics } = await fq;
  const options = (pco ?? []).map((r) => r.option as unknown as OptionWithValues).filter((o) => o && o.active)
    .map((o) => ({ ...o, values: (o.values ?? []).filter((v) => v.active).sort((a, b) => a.sort - b.sort) }));
  (product.images as ProductImage[]).sort((a, b) => a.sort - b.sort);
  return { product: product as ProductCard, fabrics: (fabrics ?? []) as Fabric[], options, measurements: (req ?? []) as MeasurementDefinition[] };
}
export async function getFabrics(): Promise<Fabric[]> {
  const sb = await supabaseServer(); if (!sb) return [];
  const { data } = await sb.from('fabrics').select('*').eq('active', true).order('sort'); return (data ?? []) as Fabric[];
}
export async function getMeasurementDefinitions(): Promise<MeasurementDefinition[]> {
  const sb = await supabaseServer(); if (!sb) return [];
  const { data } = await sb.from('measurement_definitions').select('*').eq('active', true).order('sort'); return (data ?? []) as MeasurementDefinition[];
}
export async function getSetting<T = unknown>(key: string): Promise<T | null> {
  const sb = await supabaseServer(); if (!sb) return null;
  const { data } = await sb.from('settings').select('value').eq('key', key).maybeSingle(); return (data?.value ?? null) as T | null;
}
/** Usual euro and dollar rates (Réglages), empty until they are filled in. */
export const getFxRates = async () => (await getSetting<FxRates>('fx_rates')) ?? {};
export const getPaymentMethods = async () => (await getSetting<PaymentMethodSetting[]>('payment_methods')) ?? [];
