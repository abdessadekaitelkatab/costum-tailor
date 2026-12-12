import Link from 'next/link';
import { formatMoney, lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { Empty, imageSrc } from '@/components/ui';
import { GarmentArt } from '@/components/garment-art';

export default async function AdminProducts({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requirePermission(locale, 'catalog.manage');
  const sb = (await supabaseServer())!;
  const { data } = await sb.from('products').select('id,slug,name,gender,parts,base_price,production_days,active,featured,is_demo,category:categories(name),images:product_images(storage_path,external_url,alt,sort)').order('gender').order('sort');
  const rows = (data ?? []) as unknown as { id: string; slug: string; name: LText; gender: string; parts: string[]; base_price: number; production_days: number; active: boolean; featured: boolean; is_demo: boolean; category: { name: LText } | null; images: { storage_path: string | null; external_url: string | null; alt: LText; sort: number }[] }[];
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.products')} image="/models/men-italian.webp" lead={t('pages.productsLead')} action={{ href: `/${locale}/admin/products/new`, label: t('admin.newProduct') }} />
      {rows.length === 0 ? <Empty>{t('common.empty')}</Empty> : (
        <ul className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 sm:gap-5">{rows.map((p) => { const img = [...(p.images ?? [])].sort((a, b) => a.sort - b.sort)[0]; return (
          <li key={p.id}><Link href={`/${locale}/admin/products/${p.id}`} className="group card !p-0 overflow-hidden block h-full">
            <div className="relative aspect-[4/5] bg-[#EFEBE3] overflow-hidden">
              {img
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={imageSrc(img as never)} alt={lt(p.name, locale)} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]" />
                : <GarmentArt parts={p.parts as never} gender={p.gender as never} color="#1C2A44" className="h-full w-full" title={lt(p.name, locale)} />}
              <span className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink/60 to-transparent" aria-hidden />
              <span className={`absolute top-3 start-3 badge !bg-white/90 ${p.active ? '!text-ok' : '!text-stone'}`}>{p.active ? t('common.active') : t('common.inactive')}</span>
              {p.featured && <span className="absolute top-3 end-3 inline-flex w-7 h-7 rounded-full bg-ink text-gold items-center justify-center text-xs">★</span>}
              <span className="absolute bottom-3 start-3 text-ivory text-xs tracking-[0.14em] uppercase">{t(`common.${p.gender as 'men'}`)}</span>
            </div>
            <div className="p-4">
              <h3 className="font-serif text-xl leading-tight group-hover:text-gold-dark transition-colors">{lt(p.name, locale)}</h3>
              <p className="text-xs text-stone mt-1 truncate">{p.parts.map((x) => t(`parts.${x as 'jacket'}`)).join(' + ')} · {p.production_days} {t('common.days')}</p>
              <p className="text-sm font-medium mt-2 tabular-nums">{formatMoney(p.base_price, locale)}</p>
            </div>
          </Link></li>); })}</ul>
      )}
    </div>
  );
}
