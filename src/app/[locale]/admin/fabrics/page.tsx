import Link from 'next/link';
import { formatMoney, lt, type LText, CLIENT_FABRIC_SKU } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, H } from '@/components/admin-bits';
import { Empty } from '@/components/ui';
import { FilterForm } from '@/components/lux-ui';
import { Icon } from '@/components/lux-icons';
import { ActionForm } from '@/components/forms';
import { saveSupplier } from '@/lib/actions/admin';

export default async function AdminFabrics({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; st?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const term = (sp.q ?? '').trim().slice(0, 60).replace(/[%,()]/g, ' ');
  const st = sp.st === 'on' || sp.st === 'off' ? sp.st : '';
  await requirePermission(locale, 'catalog.manage');
  const sb = (await supabaseServer())!;
  const [{ data }, { data: suppliers }] = await Promise.all([
    sb.from('fabrics').select('id,sku,name,composition,weight_gsm,color_hex,image_path,image_url,pattern,price_supplement,available,active,is_demo,supplier:suppliers(name),inventory:fabric_inventory(meters_in_stock,reorder_level)').order('sort'),
    sb.from('suppliers').select('id,name,country,email,phone').order('name'),
  ]);
  type Row = { id: string; sku: string; name: LText; composition: string; weight_gsm: number | null; color_hex: string | null; image_path: string | null; image_url: string | null; pattern: string | null; price_supplement: number; available: boolean; active: boolean; is_demo: boolean; supplier: { name: string } | null; inventory: { meters_in_stock: number; reorder_level: number } | { meters_in_stock: number; reorder_level: number }[] | null };
  const all = (data ?? []) as unknown as Row[];
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const rows = all.filter((f) => f.sku !== CLIENT_FABRIC_SKU && (!term || norm(`${f.sku} ${lt(f.name, locale)} ${f.composition}`).includes(norm(term)))
    && (st !== 'on' || (f.active && f.available)) && (st !== 'off' || !(f.active && f.available)));
  const inv = (r: Row) => (Array.isArray(r.inventory) ? r.inventory[0] : r.inventory);
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.fabrics')} image="/models/fabric-herringbone.webp" lead={t('pages.fabricsLead')} action={{ href: `/${locale}/admin/fabrics/new`, label: t('admin.newFabric') }} />
      <FilterForm className="card !shadow-none p-4 sm:p-5 mb-5 grid gap-3 sm:gap-4 grid-cols-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] items-end">
        <div className="col-span-2 md:col-span-1"><label className="label" htmlFor="f-q">{t('common.search')}</label>
          <div className="relative"><Icon name="search" size={17} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-stone pointer-events-none" />
            <input id="f-q" name="q" type="search" defaultValue={term} placeholder={t('fab.searchPh')} className="field !min-h-11 !ps-10" /></div></div>
        <div className="col-span-2 md:col-span-1"><label className="label" htmlFor="f-st">{t('fab.status')}</label>
          <select id="f-st" name="st" defaultValue={st} className="field !min-h-11"><option value="">{t('clients.filterAll')}</option><option value="on">{t('fab.onlyAvailable')}</option><option value="off">{t('fab.onlyUnavailable')}</option></select></div>
        <div className="col-span-2 md:col-span-1 flex gap-2 md:justify-end">
          <button className="btn btn-primary btn-sm !min-h-11 flex-1 md:flex-none md:px-8">{t('common.filter')}</button>
          {(term || st) && <Link href="?" className="btn btn-ghost btn-sm !min-h-11 flex-1 md:flex-none md:px-8">{t('common.reset')}</Link>}
        </div>
      </FilterForm>
      <p className="text-xs text-stone mb-3">{t('fab.count', { n: rows.length })}</p>
      {all.length === 0 ? <Empty>{t('common.empty')}</Empty> : rows.length === 0 ? <Empty>{t('fab.noMatch')}</Empty> : (
        <div className="card"><table className="table table-fixed">
          <thead><tr>
            <th className="w-[9.5rem]">{t('admin.reference')}</th><th>{t('admin.fabrics')}</th>
            <th className="hidden lg:table-cell w-[11rem]">{t('admin.supplier')}</th><th className="hidden sm:table-cell w-[6.5rem] !text-end">{t('admin.stock')}</th>
            <th className="w-[7.5rem] !text-end">{t('catalog.supplement')}</th><th className="hidden md:table-cell w-[10.5rem]">{t('common.status')}</th>
          </tr></thead>
          <tbody>{rows.map((f) => { const i = inv(f); const low = i && i.meters_in_stock <= i.reorder_level; const on = f.active && f.available; return (
            <tr key={f.id}>
              <td><Link href={`/${locale}/admin/fabrics/${f.id}`} className="link-u font-semibold tracking-[0.06em] whitespace-nowrap" dir="ltr">{f.sku}</Link></td>
              <td className="min-w-0"><div className="min-w-0 w-full text-start"><Link href={`/${locale}/admin/fabrics/${f.id}`} className="block truncate font-medium hover:text-gold-dark">{lt(f.name, locale)}</Link>
                <span className="block text-xs text-stone truncate">{f.composition}{f.weight_gsm ? ` · ${f.weight_gsm} g/m²` : ''}</span>
                <span className={`md:hidden block text-[11px] mt-0.5 ${on ? 'text-ok' : 'text-stone'}`}>{f.active ? (f.available ? t('admin.available') : t('catalog.unavailable')) : t('common.inactive')}</span></div></td>
              <td className="hidden lg:table-cell truncate text-stone">{f.supplier?.name ?? '—'}</td>
              <td className={`hidden sm:table-cell num ${low ? 'text-danger font-medium' : ''}`}>{i ? `${i.meters_in_stock} m` : '—'}</td>
              <td data-label={t('catalog.supplement')} className="num">{Number(f.price_supplement) ? `+ ${formatMoney(f.price_supplement, locale)}` : '—'}</td>
              <td className="hidden md:table-cell"><span className={`badge ${on ? '!text-ok !border-ok/40' : '!text-stone'}`}>{f.active ? (f.available ? t('admin.available') : t('catalog.unavailable')) : t('common.inactive')}</span></td>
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
