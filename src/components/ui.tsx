import Link from 'next/link';
import type { Fabric, Locale, ProductImage } from '@ct/shared';
import { formatMoney, lt, makeT } from '@ct/shared';
import { isConfigured, publicStorageUrl } from '@/lib/supabase/env';
import { GarmentArt } from './garment-art';
import type { ProductCard as PC } from '@/lib/catalog';

export function NotConfigured({ locale }: { locale: Locale }) {
  if (isConfigured) return null;
  const t = makeT(locale);
  return <div className="border border-gold/60 bg-gold/10 text-ink px-4 py-3 text-sm" role="status">{t('common.notConfigured')} <span className="text-stone">(NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY)</span></div>;
}
export function DemoBadge({ show, locale }: { show: boolean; locale: Locale }) {
  // Hidden at the person's request (2026-12-11); demo items are still flagged in the database (is_demo).
  void show; void locale; return null;
}
export function imageSrc(img: ProductImage) { return img.storage_path ? publicStorageUrl(img.storage_path) : (img.external_url ?? ''); }

export function ProductCard({ p, locale, color }: { p: PC; locale: Locale; color?: string | null }) {
  const t = makeT(locale);
  const img = p.images?.[0];
  return (
    <Link href={`/${locale}/products/${p.slug}`} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden bg-[#EFEBE3]">
        {img
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={imageSrc(img)} alt={lt(img.alt, locale) || lt(p.name, locale)} className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]" loading="lazy" />
          : <GarmentArt parts={p.parts} gender={p.gender} color={color ?? (p.gender === 'women' ? '#33363B' : '#1C2A44')} className="h-full w-full transition duration-700 group-hover:scale-[1.03]" title={lt(p.name, locale)} />}
        <div className="absolute top-3 start-3"><DemoBadge show={p.is_demo} locale={locale} /></div>
      </div>
      <div className="pt-4 flex items-baseline justify-between gap-4">
        <h3 className="font-serif text-xl">{lt(p.name, locale)}</h3>
        <p className="text-sm text-stone whitespace-nowrap">{t('common.from')} {formatMoney(p.base_price, locale, p.currency)}</p>
      </div>
      {p.category && <p className="text-xs text-stone mt-1">{lt(p.category.name, locale)}</p>}
    </Link>
  );
}

/** Fabric photo URL (uploaded photo first), used as the cloth texture on garment drawings. */
export function fabricTexture(f?: Pick<Fabric, 'image_path' | 'image_url'> | null) { return f ? (f.image_path ? publicStorageUrl(f.image_path) : f.image_url) || null : null; }
export function isCheck(f?: Pick<Fabric, 'pattern'> | null) { const p = (f?.pattern ?? '').toLowerCase(); return p.includes('carreau') || p.includes('check') || p.includes('galles'); }

export function Swatch({ f, size = 56 }: { f: Pick<Fabric, 'color_hex' | 'image_path' | 'image_url' | 'pattern'>; size?: number }) {
  const src = f.image_path ? publicStorageUrl(f.image_path) : f.image_url;
  const check = (f.pattern ?? '').toLowerCase().includes('carreau') || (f.pattern ?? '').toLowerCase().includes('check');
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" width={size} height={size} className="object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden className="inline-block" style={{ width: size, height: size, background: f.color_hex ?? '#999',
        backgroundImage: check ? 'repeating-linear-gradient(0deg,rgba(255,255,255,.18) 0 1px,transparent 1px 9px),repeating-linear-gradient(90deg,rgba(255,255,255,.18) 0 1px,transparent 1px 9px)'
          : 'repeating-linear-gradient(45deg,rgba(255,255,255,.07) 0 2px,transparent 2px 5px)' }} />;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty-state text-stone"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#B69A6A" strokeWidth="1.4" aria-hidden><path d="M12 3.5 13.8 10l6.7 2-6.7 2L12 20.5 10.2 14l-6.7-2 6.7-2z" /></svg><div className="text-sm">{children}</div></div>;
}
export function PageTitle({ eyebrow, title, lead }: { eyebrow?: string; title: string; lead?: string }) {
  return (
    <div className="pt-12 pb-8">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 className="h-display text-4xl md:text-6xl mt-2">{title}</h1>
      {lead && <p className="mt-4 max-w-2xl text-stone">{lead}</p>}
    </div>
  );
}
