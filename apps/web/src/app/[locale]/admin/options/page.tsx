import { lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, H } from '@/components/admin-bits';
import { ActionForm } from '@/components/forms';
import { hasOptionArt, OptionArt } from '@/components/option-art';
import { addOption, addOptionValue, saveOptionValue, toggleOption } from '@/lib/actions/admin';

const PARTS = ['jacket', 'trousers', 'waistcoat', 'shirt', 'extras'] as const;
type Opt = { id: string; code: string; part: string; name: LText; input_type: string; required: boolean; price_supplement: number; active: boolean; values: { id: string; code: string; name: LText; price_supplement: number; is_default: boolean; active: boolean; sort: number }[] };

export default async function AdminOptions({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requirePermission(locale, 'catalog.manage');
  const sb = (await supabaseServer())!;
  const { data } = await sb.from('customization_options').select('id,code,part,name,input_type,required,price_supplement,active,values:customization_values(id,code,name,price_supplement,is_default,active,sort)').order('sort');
  const opts = (data ?? []) as unknown as Opt[];
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.options')} image="/models/atelier-tape.webp" lead={t('pages.optionsLead')} />
      <nav className="sticky top-[68px] z-10 flex gap-2 overflow-x-auto py-2 mb-4 -mx-1 px-1 bg-[#F7F4EE]">{PARTS.filter((p) => opts.some((o) => o.part === p)).map((p) => <a key={p} href={`#part-${p}`} className="chip bg-white/90 backdrop-blur">{t(`parts.${p}`)} <span className="text-stone">{opts.filter((o) => o.part === p).length}</span></a>)}</nav>
      {PARTS.map((part) => {
        const list = opts.filter((o) => o.part === part);
        if (!list.length) return null;
        return (
          <section key={part} id={`part-${part}`} className="mb-10 scroll-mt-32">
            <h2 className="font-serif text-[1.9rem] mb-4 flex items-baseline gap-3">{t(`parts.${part}`)}<span className="text-xs font-sans text-stone">{list.length}</span></h2>
            <div className="grid xl:grid-cols-2 gap-4 items-start">{list.map((o) => (
              <details key={o.id} className="card p-5 open:xl:col-span-2 group">
                <summary className="cursor-pointer flex flex-wrap items-center gap-3 list-none">
                  {hasOptionArt(o.code) && o.values[0] && <span className="inline-flex w-11 h-11 rounded-lg bg-[#F4EEE4] items-center justify-center overflow-hidden"><OptionArt option={o.code} value={[...o.values].sort((a, b) => a.sort - b.sort)[0]!.code} className="w-9 h-9" /></span>}
                  <span className="font-medium">{lt(o.name, locale)}</span><span className="text-xs text-stone">{o.values.length || ''}</span><span className="text-xs text-stone" dir="ltr">{o.code}</span>
                  <span className="badge">{t(`admin.${o.input_type as 'single'}`)}</span>{o.required && <span className="badge">{t('common.required')}</span>}
                  {!o.active && <span className="badge !text-danger">{t('common.inactive')}</span>}
                </summary>
                <form action={toggleOption} className="flex flex-wrap items-end gap-3 mt-4 text-sm">
                  <H locale={locale} /><input type="hidden" name="id" value={o.id} /><input type="hidden" name="active" value={String(!o.active)} />
                  {o.input_type === 'text' && <label>{t('admin.supplement')}<input name="price_supplement" inputMode="decimal" defaultValue={o.price_supplement} className="field !min-h-9 w-32 mt-1" /></label>}
                  {o.input_type !== 'text' && <input type="hidden" name="price_supplement" value={o.price_supplement} />}
                  <button className="btn btn-ghost btn-sm">{o.active ? t('common.inactive') : t('common.active')}</button>
                </form>
                {o.input_type !== 'text' && (
                  <>
                    <div className="overflow-x-auto mt-4"><table className="table">
                      <thead><tr><th>{t('common.name')}</th><th>{t('admin.supplement')}</th><th>{t('admin.isDefault')}</th><th>{t('common.active')}</th><th></th></tr></thead>
                      <tbody>{[...o.values].sort((a, b) => a.sort - b.sort).map((v) => (
                        <tr key={v.id}>
                          <td><span className="inline-flex items-center gap-2">{hasOptionArt(o.code) && <span className="inline-flex w-8 h-8 rounded bg-[#F4EEE4] items-center justify-center shrink-0"><OptionArt option={o.code} value={v.code} className="w-7 h-7" /></span>}{lt(v.name, locale)}</span> <span className="text-xs text-stone" dir="ltr">{v.code}</span></td>
                          <td colSpan={4} className="!p-0">
                            <form action={saveOptionValue} className="grid grid-cols-[8rem_6rem_6rem_auto] items-center gap-2 p-2">
                              <H locale={locale} /><input type="hidden" name="id" value={v.id} />
                              <input name="price_supplement" inputMode="decimal" defaultValue={v.price_supplement} aria-label={t('admin.supplement')} className="field !min-h-9" />
                              <input type="checkbox" name="is_default" defaultChecked={v.is_default} aria-label={t('admin.isDefault')} />
                              <input type="checkbox" name="active" defaultChecked={v.active} aria-label={t('common.active')} />
                              <button className="btn btn-ghost btn-sm">{t('common.save')}</button>
                            </form>
                          </td>
                        </tr>
                      ))}</tbody>
                    </table></div>
                    <ActionForm action={addOptionValue} submit={t('admin.newValue')} pendingLabel={t('common.saving')} className="mt-4 grid sm:grid-cols-4 gap-2" resetOnOk>
                      <H locale={locale} /><input type="hidden" name="option_id" value={o.id} />
                      <input name="code" required pattern="[a-z0-9_]+" placeholder={t('admin.code')} dir="ltr" className="field !min-h-10" />
                      <input name="name_fr" required placeholder="FR" className="field !min-h-10" />
                      <input name="name_ar" placeholder="AR" dir="rtl" className="field !min-h-10" />
                      <input name="name_en" placeholder="EN" className="field !min-h-10" />
                      <input name="price_supplement" inputMode="decimal" placeholder={t('admin.supplement')} className="field !min-h-10" />
                    </ActionForm>
                  </>
                )}
              </details>
            ))}</div>
          </section>
        );
      })}
      <ActionForm action={addOption} submit={t('admin.newOption')} pendingLabel={t('common.saving')} className="card p-6" resetOnOk>
        <h2 className="font-serif text-2xl mb-4">{t('admin.newOption')}</h2>
        <H locale={locale} />
        <div className="grid sm:grid-cols-3 gap-3">
          <input name="code" required pattern="[a-z0-9_]+" placeholder={t('admin.code')} dir="ltr" className="field" />
          <select name="part" className="field" aria-label={t('admin.parts')}>{PARTS.map((p) => <option key={p} value={p}>{t(`parts.${p}`)}</option>)}</select>
          <select name="input_type" className="field" aria-label={t('admin.inputType')}><option value="single">{t('admin.single')}</option><option value="multi">{t('admin.multi')}</option><option value="text">{t('admin.text')}</option></select>
          <input name="name_fr" required placeholder="FR" className="field" /><input name="name_ar" placeholder="AR" dir="rtl" className="field" /><input name="name_en" placeholder="EN" className="field" />
        </div>
        <label className="flex items-center gap-2 text-sm mt-3"><input type="checkbox" name="required" /> {t('common.required')}</label>
      </ActionForm>
    </div>
  );
}
