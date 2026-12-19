import Link from 'next/link';
import { notFound } from 'next/navigation';
import { lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { ActionForm } from '@/components/forms';
import { H } from '@/components/admin-bits';
import { DemoBadge } from '@/components/ui';
import { publicStorageUrl } from '@/lib/supabase/env';
import { addProductImage, deleteProductImage, saveProduct } from '@/lib/actions/admin';

const LANGS = [['fr', 'Français'], ['ar', 'العربية'], ['en', 'English']] as const;
const PARTS = ['jacket', 'trousers', 'waistcoat', 'shirt'] as const;

export default async function ProductEditor({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  await requirePermission(locale, 'catalog.manage');
  const sb = (await supabaseServer())!;
  const isNew = id === 'new';
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data: p }, { data: cats }, { data: opts }, { data: fabs }, { data: linkedO }, { data: linkedF }, { data: imgs }] = await Promise.all([
    isNew ? Promise.resolve({ data: null }) : sb.from('products').select('*').eq('id', id).maybeSingle(),
    sb.from('categories').select('id,name,gender').order('gender').order('sort'),
    sb.from('customization_options').select('id,code,part,name,active').order('part').order('sort'),
    sb.from('fabrics').select('id,sku,name,active,archived_at').order('sort'),
    isNew ? Promise.resolve({ data: [] }) : sb.from('product_customization_options').select('option_id').eq('product_id', id),
    isNew ? Promise.resolve({ data: [] }) : sb.from('product_fabrics').select('fabric_id').eq('product_id', id),
    isNew ? Promise.resolve({ data: [] }) : sb.from('product_images').select('*').eq('product_id', id).order('sort'),
  ]);
  if (!isNew && !p) notFound();
  const oSet = new Set((linkedO ?? []).map((x) => x.option_id)), fSet = new Set((linkedF ?? []).map((x) => x.fabric_id));
  const name = (p?.name ?? {}) as LText, desc = (p?.description ?? {}) as LText;
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/products`}>{t('admin.products')}</Link></p>
      <h1 className="h-display text-4xl mt-1">{isNew ? t('admin.newProduct') : lt(name, locale)} <DemoBadge show={Boolean(p?.is_demo)} locale={locale} /></h1>
      <ActionForm action={saveProduct} submit={t('common.save')} pendingLabel={t('common.saving')} className="card p-6 mt-8 space-y-6">
        <H locale={locale} />{p && <input type="hidden" name="id" value={p.id} />}
        <div className="grid md:grid-cols-3 gap-4">
          {LANGS.map(([l, label]) => <div key={l}><label className="label" htmlFor={`n_${l}`}>{t('admin.nameIn', { lang: label })}</label><input id={`n_${l}`} name={`name_${l}`} required={l === 'fr'} dir={l === 'ar' ? 'rtl' : 'ltr'} defaultValue={name[l] ?? ''} className="field" /></div>)}
          {LANGS.map(([l, label]) => <div key={l}><label className="label" htmlFor={`d_${l}`}>{t('admin.descIn', { lang: label })}</label><textarea id={`d_${l}`} name={`description_${l}`} rows={4} dir={l === 'ar' ? 'rtl' : 'ltr'} defaultValue={desc[l] ?? ''} className="field" /></div>)}
        </div>
        <div className="grid md:grid-cols-4 gap-4">
          <div><label className="label" htmlFor="slug">{t('admin.slug')}</label><input id="slug" name="slug" required pattern="[a-z0-9-]+" dir="ltr" defaultValue={p?.slug ?? ''} className="field" /></div>
          <div><label className="label" htmlFor="cat">{t('admin.category')}</label><select id="cat" name="category_id" required defaultValue={p?.category_id ?? ''} className="field"><option value="" disabled>—</option>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{t(`common.${c.gender as 'men'}`)} · {lt(c.name as LText, locale)}</option>)}</select></div>
          <div><label className="label" htmlFor="g">{t('measure.gender')}</label><select id="g" name="gender" defaultValue={p?.gender ?? 'men'} className="field"><option value="men">{t('common.men')}</option><option value="women">{t('common.women')}</option></select></div>
          {/* no price on models: each client's price is typed in the order */}
          <input type="hidden" name="base_price" value={p?.base_price ?? 0} />
          <div><label className="label" htmlFor="pd">{t('admin.productionDays')}</label><input id="pd" name="production_days" type="number" min={1} max={365} required defaultValue={p?.production_days ?? 21} className="field" /></div>
          <fieldset className="md:col-span-2"><legend className="label">{t('admin.parts')}</legend><div className="flex flex-wrap gap-4 mt-2">{PARTS.map((x) => <label key={x} className="flex items-center gap-2 text-sm"><input type="checkbox" name="parts" value={x} defaultChecked={p?.parts?.includes(x)} />{t(`parts.${x}`)}</label>)}</div></fieldset>
          <div className="flex flex-col gap-2 pt-6 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={p?.active ?? false} />{t('common.active')}</label><label className="flex items-center gap-2"><input type="checkbox" name="featured" defaultChecked={p?.featured ?? false} />{t('admin.featured')}</label></div>
        </div>
        <fieldset><legend className="label">{t('admin.linkedOptions')}</legend>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1 mt-2 text-sm">{(opts ?? []).map((o) => <label key={o.id} className={`flex items-center gap-2 ${o.active ? '' : 'text-stone'}`}><input type="checkbox" name="options" value={o.id} defaultChecked={oSet.has(o.id)} />{t(`parts.${o.part as 'jacket'}`)} · {lt(o.name as LText, locale)}</label>)}</div></fieldset>
        <fieldset><legend className="label">{t('admin.linkedFabrics')}</legend>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1 mt-2 text-sm">{(fabs ?? []).filter((f) => !f.archived_at || fSet.has(f.id)).map((f) => <label key={f.id} className={`flex items-center gap-2 ${f.active ? '' : 'text-stone'}`}><input type="checkbox" name="fabrics" value={f.id} defaultChecked={fSet.has(f.id)} /><span dir="ltr">{f.sku}</span> · {lt(f.name as LText, locale)}</label>)}</div></fieldset>
      </ActionForm>

      {p && (
        <section className="card p-6 mt-8">
          <h2 className="font-serif text-2xl">{t('admin.images')}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
            {(imgs ?? []).map((im) => (
              <figure key={im.id} className="border hairline">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={im.storage_path ? publicStorageUrl(im.storage_path) : im.external_url} alt={lt(im.alt as LText, locale)} className="aspect-[3/4] object-cover w-full" />
                <form action={deleteProductImage} className="p-2"><H locale={locale} /><input type="hidden" name="id" value={im.id} /><input type="hidden" name="product_id" value={p.id} /><button className="text-xs text-danger underline">{t('common.delete')}</button></form>
              </figure>
            ))}
          </div>
          <ActionForm action={addProductImage} submit={t('admin.uploadImage')} pendingLabel={t('common.saving')} className="mt-6" resetOnOk>
            <H locale={locale} /><input type="hidden" name="product_id" value={p.id} />
            <input type="file" name="file" accept="image/jpeg,image/png,image/webp" required className="text-sm" />
            <p className="text-xs text-stone mt-1">{t('admin.images_hint')}</p>
            <input name="alt_fr" placeholder="Alt (FR)" className="field mt-3 max-w-md" />
          </ActionForm>
        </section>
      )}
    </div>
  );
}
