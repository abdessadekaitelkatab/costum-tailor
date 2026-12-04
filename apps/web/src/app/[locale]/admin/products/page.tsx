import Link from 'next/link';
import { formatMoney, lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { DemoBadge, Empty } from '@/components/ui';

export default async function AdminProducts({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requirePermission(locale, 'catalog.manage');
  const sb = (await supabaseServer())!;
  const { data } = await sb.from('products').select('id,slug,name,gender,parts,base_price,production_days,active,featured,is_demo,category:categories(name)').order('gender').order('sort');
  const rows = (data ?? []) as unknown as { id: string; slug: string; name: LText; gender: string; parts: string[]; base_price: number; production_days: number; active: boolean; featured: boolean; is_demo: boolean; category: { name: LText } | null }[];
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.products')} action={{ href: `/${locale}/admin/products/new`, label: t('admin.newProduct') }} />
      {rows.length === 0 ? <Empty>{t('common.empty')}</Empty> : (
        <div className="overflow-x-auto card"><table className="table">
          <thead><tr><th>{t('common.name')}</th><th>{t('admin.category')}</th><th>{t('admin.parts')}</th><th>{t('admin.productionDays')}</th><th>{t('common.status')}</th><th className="!text-end">{t('admin.basePrice')}</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id}>
              <td><Link className="link-u font-medium" href={`/${locale}/admin/products/${p.id}`}>{lt(p.name, locale)}</Link> <DemoBadge show={p.is_demo} locale={locale} /><div className="text-xs text-stone" dir="ltr">{p.slug}</div></td>
              <td>{lt(p.category?.name, locale)} · {t(`common.${p.gender as 'men'}`)}</td>
              <td>{p.parts.map((x) => t(`parts.${x as 'jacket'}`)).join(' + ')}</td>
              <td>{p.production_days}</td>
              <td><span className={`badge ${p.active ? '!text-ok' : ''}`}>{p.active ? t('common.active') : t('common.inactive')}</span>{p.featured && <span className="badge ms-1">★</span>}</td>
              <td className="num">{formatMoney(p.base_price, locale)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
