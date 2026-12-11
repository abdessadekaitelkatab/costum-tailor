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
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.fabrics')} image="/models/fabric-herringbone.webp" lead={t('pages.fabricsLead')} action={{ href: `/${locale}/admin/fabrics/new`, label: t('admin.newFabric') }} />
      {rows.length === 0 ? <Empty>{t('common.empty')}</Empty> : (
        <ul className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 sm:gap-5">{rows.map((f) => { const i = inv(f); const low = i && i.meters_in_stock <= i.reorder_level; return (
          <li key={f.id}><Link href={`/${locale}/admin/fabrics/${f.id}`} className="group card !p-0 overflow-hidden block h-full">
            <div className="relative aspect-[5/4] overflow-hidden"><div className="absolute inset-0 [&>*]:!w-full [&>*]:!h-full [&>*]:!max-w-none [&>*]:!rounded-none [&>*]:transition [&>*]:duration-700 group-hover:[&>*]:scale-[1.05]"><Swatch f={f} size={400} /></div>
              <span className={`absolute top-3 start-3 badge !bg-white/90 ${f.active && f.available ? '!text-ok' : '!text-stone'}`}>{f.active ? (f.available ? t('admin.available') : '—') : t('common.inactive')}</span></div>
            <div className="p-4">
              <h3 className="font-serif text-xl leading-tight truncate group-hover:text-gold-dark transition-colors">{lt(f.name, locale)}</h3>
              <p className="text-xs text-stone mt-0.5" dir="ltr">{f.sku}</p>
              <p className="text-xs text-ink-2/80 mt-2 truncate">{f.composition}{f.weight_gsm ? ` · ${f.weight_gsm} g/m²` : ''}</p>
              <div className="flex justify-between items-center mt-3 text-xs"><span className={low ? 'text-danger font-medium' : 'text-stone'}>{i ? `${i.meters_in_stock} m` : '—'}</span><span className="font-medium tabular-nums">+ {formatMoney(f.price_supplement, locale)}</span></div>
            </div>
          </Link></li>); })}</ul>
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
