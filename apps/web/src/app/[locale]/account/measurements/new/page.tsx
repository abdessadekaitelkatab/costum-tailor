import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { createMeasurementProfile } from '@/lib/actions/account';
import { ActionForm } from '@/components/forms';

export default async function NewProfile({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ gender?: string; parts?: string; next?: string }> }) {
  const { locale, t } = await i18n(params);
  await requireViewer(locale);
  const sp = await searchParams;
  return (
    <div className="max-w-xl">
      <h1 className="h-display text-4xl sm:text-5xl">{t('measure.newProfile')}</h1>
      <p className="text-stone mt-3">{t('measure.lead')}</p>
      <ActionForm action={createMeasurementProfile} submit={t('common.continue')} pendingLabel={t('common.saving')} className="mt-8 space-y-5">
        <input type="hidden" name="locale" value={locale} />
        {sp.parts && <input type="hidden" name="parts" value={sp.parts} />}
        {sp.next && <input type="hidden" name="next" value={sp.next} />}
        <div><label className="label" htmlFor="name">{t('measure.profileName')}</label><input id="name" name="name" required maxLength={80} placeholder={t('measure.profileNamePh')} className="field" /></div>
        <fieldset><legend className="label">{t('measure.gender')}</legend><div className="flex gap-3">
          {(['men', 'women'] as const).map((g) => <label key={g} className="flex-1 border hairline p-4 flex gap-3 items-center has-[:checked]:border-ink cursor-pointer"><input type="radio" name="gender" value={g} defaultChecked={(sp.gender ?? 'men') === g} className="accent-[#111]" />{g === 'men' ? t('common.men') : t('common.women')}</label>)}
        </div></fieldset>
        <div className="grid grid-cols-2 gap-4">
          <div><label className="label" htmlFor="height">{t('measure.height')}</label><input id="height" name="height" inputMode="decimal" className="field" /></div>
          <div><label className="label" htmlFor="weight">{t('measure.weight')}</label><input id="weight" name="weight" inputMode="decimal" className="field" /></div>
        </div>
        <div><label className="label" htmlFor="fit">{t('measure.fit')}</label><select id="fit" name="fit" className="field" defaultValue="regular"><option value="slim">{t('measure.fitSlim')}</option><option value="regular">{t('measure.fitRegular')}</option><option value="relaxed">{t('measure.fitRelaxed')}</option></select></div>
      </ActionForm>
    </div>
  );
}
