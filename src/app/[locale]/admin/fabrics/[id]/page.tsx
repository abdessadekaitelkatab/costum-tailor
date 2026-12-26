import Link from 'next/link';
import { notFound } from 'next/navigation';
import { lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { ActionForm } from '@/components/forms';
import { H } from '@/components/admin-bits';
import { DemoBadge } from '@/components/ui';
import { saveFabric } from '@/lib/actions/admin';

const LANGS = [['fr', 'Français'], ['ar', 'العربية'], ['en', 'English']] as const;

export default async function FabricEditor({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  await requirePermission(locale, 'catalog.manage');
  const isNew = id === 'new';
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = (await supabaseServer())!;
  const [{ data: f }, { data: suppliers }, { data: inv }] = await Promise.all([
    isNew ? Promise.resolve({ data: null }) : sb.from('fabrics').select('*').eq('id', id).maybeSingle(),
    sb.from('suppliers').select('id,name').order('name'),
    isNew ? Promise.resolve({ data: null }) : sb.from('fabric_inventory').select('meters_in_stock').eq('fabric_id', id).maybeSingle(),
  ]);
  if (!isNew && !f) notFound();
  const name = (f?.name ?? {}) as LText;
  const field = (n: string, label: string, def: unknown, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="label" htmlFor={n}>{label}</label><input id={n} name={n} defaultValue={def == null ? '' : String(def)} className="field" {...extra} /></div>
  );
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/fabrics`}>{t('admin.fabrics')}</Link></p>
      <h1 className="h-display text-4xl mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">{f?.sku && <span className="font-sans text-2xl font-semibold tracking-[0.06em] text-gold-dark" dir="ltr">{f.sku}</span>}{isNew ? t('admin.newFabric') : lt(name, locale)} <DemoBadge show={Boolean(f?.is_demo)} locale={locale} /></h1>
      <ActionForm action={saveFabric} submit={t('common.save')} pendingLabel={t('common.saving')} className="card p-6 mt-8 space-y-6">
        <H locale={locale} />{f && <input type="hidden" name="id" value={f.id} />}
        <div className="grid md:grid-cols-3 gap-4">
          {LANGS.map(([l, label]) => field(`name_${l}`, t('admin.nameIn', { lang: label }), name[l], { required: l === 'fr', dir: l === 'ar' ? 'rtl' : 'ltr', maxLength: 120 }))}
        </div>
        <div className="grid md:grid-cols-4 gap-4">
          {field('sku', t('admin.sku'), f?.sku, { required: true, dir: 'ltr', maxLength: 40 })}
          {field('composition', t('admin.composition'), f?.composition, { required: true, maxLength: 200 })}
          {field('weight_gsm', t('admin.weight'), f?.weight_gsm, { type: 'number', min: 50, max: 1000 })}
          {field('color_fr', t('admin.color'), (f?.color_name as LText | undefined)?.fr, { maxLength: 60 })}
          {field('color_hex', t('admin.colorHex'), f?.color_hex, { pattern: '#[0-9A-Fa-f]{6}', dir: 'ltr' })}
          {field('texture', t('admin.texture'), f?.texture, { maxLength: 60 })}
          {field('pattern', t('admin.pattern'), f?.pattern, { maxLength: 60 })}
          {field('season', t('admin.season'), f?.season, { maxLength: 60 })}
          {field('price_supplement', t('admin.supplement'), f?.price_supplement ?? 0, { inputMode: 'decimal', required: true })}
          {field('meters_in_stock', t('admin.stock'), inv?.meters_in_stock, { inputMode: 'decimal' })}
          <div><label className="label" htmlFor="sup">{t('admin.supplier')}</label><select id="sup" name="supplier_id" defaultValue={f?.supplier_id ?? ''} className="field"><option value="">—</option>{(suppliers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div className="flex flex-col gap-2 pt-6 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={f?.active ?? true} />{t('common.active')}</label><label className="flex items-center gap-2"><input type="checkbox" name="available" defaultChecked={f?.available ?? true} />{t('admin.available')}</label></div>
        </div>
        <div><label className="label" htmlFor="file">{t('admin.photo')}</label><input id="file" type="file" name="file" accept="image/jpeg,image/png,image/webp" className="text-sm" /><p className="text-xs text-stone mt-1">{t('admin.images_hint')}</p></div>
      </ActionForm>
    </div>
  );
}
