import Link from 'next/link';
import { formatMoney, lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, H } from '@/components/admin-bits';
import { DemoBadge, Empty, Swatch } from '@/components/ui';
import { ActionForm } from '@/components/forms';
import { saveSupplier } from '@/lib/actions/admin';

export default async function AdminFabrics({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requirePermission(locale, 'catalog.manage');
  const sb = (await supabaseServer())!;
  const [{ data }, { data: suppliers }] = await Promise.all([
    sb.from('fabrics').select('id,sku,name,composition,weight_gsm,color_hex,image_path,image_url,pattern,price_supplement,available,active,is_demo,supplier:suppliers(name),inventory:fabric_inventory(meters_in_stock,reorder_level)').order('sort'),
    sb.from('suppliers').select('id,name,country,email,phone').order('name'),
  ]);
  type Row = { id: string; sku: string; name: LText; composition: string; weight_gsm: number | null; color_hex: string | null; image_path: string | null; image_url: string | null; pattern: string | null; price_supplement: number; available: boolean; active: boolean; is_demo: boolean; supplier: { name: string } | null; inventory: { meters_in_stock: number; reorder_level: number } | { meters_in_stock: number; reorder_level: number }[] | null };
  const rows = (data ?? []) as unknown as Row[];
  const inv = (r: Row) => (Array.isArray(r.inventory) ? r.inventory[0] : r.inventory);
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.fabrics')} action={{ href: `/${locale}/admin/fabrics/new`, label: t('admin.newFabric') }} />
      {rows.length === 0 ? <Empty>{t('common.empty')}</Empty> : (
        <div className="overflow-x-auto card"><table className="table">
          <thead><tr><th></th><th>{t('common.name')}</th><th>{t('admin.composition')}</th><th>{t('admin.supplier')}</th><th>{t('admin.stock')}</th><th>{t('common.status')}</th><th className="!text-end">{t('admin.supplement')}</th></tr></thead>
          <tbody>{rows.map((f) => { const i = inv(f); const low = i && i.meters_in_stock <= i.reorder_level; return (
            <tr key={f.id}>
              <td className="w-12"><Swatch f={f} size={36} /></td>
              <td><Link className="link-u font-medium" href={`/${locale}/admin/fabrics/${f.id}`}>{lt(f.name, locale)}</Link> <DemoBadge show={f.is_demo} locale={locale} /><div className="text-xs text-stone" dir="ltr">{f.sku}</div></td>
              <td>{f.composition}{f.weight_gsm ? ` · ${f.weight_gsm} g/m²` : ''}</td>
              <td>{f.supplier?.name ?? '—'}</td>
              <td className={low ? 'text-danger' : ''}>{i ? `${i.meters_in_stock} m` : '—'}</td>
              <td><span className={`badge ${f.active && f.available ? '!text-ok' : ''}`}>{f.active ? (f.available ? t('admin.available') : '—') : t('common.inactive')}</span></td>
              <td className="num">{formatMoney(f.price_supplement, locale)}</td>
            </tr>); })}</tbody>
        </table></div>
      )}
      <section className="mt-12 grid lg:grid-cols-2 gap-8">
        <div>
          <h2 className="font-serif text-2xl mb-4">{t('admin.suppliers')}</h2>
          {(suppliers ?? []).length ? <ul className="card divide-y divide-line text-sm">{suppliers!.map((s) => <li key={s.id} className="p-4"><p className="font-medium">{s.name}</p><p className="text-stone">{[s.country, s.email, s.phone].filter(Boolean).join(' · ')}</p></li>)}</ul> : <Empty>{t('common.empty')}</Empty>}
        </div>
        <ActionForm action={saveSupplier} submit={t('common.add')} pendingLabel={t('common.saving')} className="card p-6" resetOnOk>
          <h3 className="font-serif text-xl mb-4">{t('admin.newSupplier')}</h3>
          <H locale={locale} />
          <label className="label" htmlFor="sn">{t('common.name')}</label><input id="sn" name="name" required maxLength={120} className="field" />
          <div className="grid sm:grid-cols-3 gap-3 mt-3">
            <div><label className="label" htmlFor="sc">{t('admin.country')}</label><input id="sc" name="country" maxLength={60} className="field" /></div>
            <div><label className="label" htmlFor="se">{t('common.email')}</label><input id="se" name="email" type="email" maxLength={120} className="field" /></div>
            <div><label className="label" htmlFor="sp">{t('common.phone')}</label><input id="sp" name="phone" maxLength={40} className="field" /></div>
          </div>
        </ActionForm>
      </section>
    </div>
  );
}
