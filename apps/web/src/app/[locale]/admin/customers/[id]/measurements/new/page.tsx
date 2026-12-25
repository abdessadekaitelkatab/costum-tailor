import Link from 'next/link';
import { notFound } from 'next/navigation';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { createClientMeasurementProfile } from '@/lib/actions/admin';
import { orderResume } from '@/lib/after-measures';
import { ActionForm } from '@/components/forms';

export default async function NewClientProfile({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ gender?: string; then?: string }> }) {
  const { gender: wanted, then } = await searchParams;
  const { locale, t } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requirePermission(locale, 'measurements.manage');
  const sb = (await supabaseServer())!;
  const [{ data: c }, { data: cp }] = await Promise.all([
    sb.from('profiles').select('id,full_name,email').eq('id', id).maybeSingle(),
    sb.from('customer_profiles').select('gender').eq('user_id', id).maybeSingle(),
  ]);
  if (!c) notFound();
  const gender = (wanted ?? cp?.gender) === 'women' ? 'women' : 'men';
  return (
    <div className="max-w-xl">
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers/${id}`}>{c.full_name ?? c.email}</Link></p>
      <h1 className="h-display text-4xl mt-1">{t('shop.newProfile')}</h1>
      <ActionForm action={createClientMeasurementProfile} submit={t('common.continue')} pendingLabel={t('common.saving')} className="mt-8 space-y-5" draft={{ id: `profile-new:${id}`, label: t('shop.newProfile'), detail: c.full_name ?? c.email ?? undefined }}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="customer_id" value={id} />
        <input type="hidden" name="then" value={orderResume(then)} />
        <div><label className="label" htmlFor="name">{t('measure.profileName')}</label><input id="name" name="name" required maxLength={80} defaultValue={t('shop.measuredBy')} className="field" /></div>
        <fieldset><legend className="label">{t('measure.gender')}</legend><div className="flex gap-3">
          {(['men', 'women'] as const).map((g) => <label key={g} className="flex-1 border hairline p-4 flex gap-3 items-center has-[:checked]:border-ink cursor-pointer"><input type="radio" name="gender" value={g} defaultChecked={gender === g} className="accent-[#111]" />{t(`common.${g}`)}</label>)}
        </div></fieldset>
        <div className="grid grid-cols-2 gap-4">
          <div><label className="label" htmlFor="height">{t('measure.height')}</label><input id="height" name="height" inputMode="decimal" className="field" /></div>
          <div><label className="label" htmlFor="weight">{t('measure.weight')}</label><input id="weight" name="weight" inputMode="decimal" className="field" /></div>
        </div>
        <div><label className="label" htmlFor="notes">{t('shop.notes')} · {t('common.optional')}</label><textarea id="notes" name="notes" maxLength={2000} className="field min-h-20" /></div>
      </ActionForm>
    </div>
  );
}
