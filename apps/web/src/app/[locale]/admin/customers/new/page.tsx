import Link from 'next/link';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { createWalkInClient } from '@/lib/actions/admin';
import { ActionForm } from '@/components/forms';
import { SourcePicker } from '@/components/source-picker';
import { IntakePicker } from '@/components/intake-picker';
import { supabaseServer } from '@/lib/supabase/server';

export default async function NewWalkInClient({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await requirePermission(locale, 'measurements.manage');
  const sb = (await supabaseServer())!;
  const { data: me } = await sb.from('profiles').select('atelier').eq('id', v.id).maybeSingle();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());
  return (
    <div className="max-w-3xl">
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers`}>{t('admin.customers')}</Link></p>
      <h1 className="h-display text-4xl mt-1">{t('shop.newClient')}</h1>
      <p className="text-stone mt-3 text-sm">{t('shop.newClientLead')}</p>
      <ActionForm action={createWalkInClient} submit={t('shop.create')} pendingLabel={t('common.saving')} className="mt-8 space-y-5" draft={{ id: 'client-new', label: t('shop.newClient'), detailFrom: ['first_name', 'last_name'] }}>
        <input type="hidden" name="locale" value={locale} />
        <section className="card !shadow-none p-5 sm:p-6 bg-ivory/60"><IntakePicker locale={locale} atelier={(me as { atelier?: string | null } | null)?.atelier} /></section>
        <div className="max-w-[12rem]"><label className="label" htmlFor="sheet_date">{t('shop.sheetDate')}</label><input id="sheet_date" name="sheet_date" type="date" required defaultValue={today} max={today} className="field" /></div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label className="label" htmlFor="last_name">{t('shop.lastName')}</label><input id="last_name" name="last_name" required maxLength={60} className="field" autoComplete="off" /></div>
          <div><label className="label" htmlFor="first_name">{t('shop.firstName')}</label><input id="first_name" name="first_name" required maxLength={60} className="field" autoComplete="off" /></div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label className="label" htmlFor="phone">{t('common.phone')}</label><input id="phone" name="phone" type="tel" maxLength={40} className="field" dir="ltr" autoComplete="off" /></div>
          <div><label className="label" htmlFor="email">{t('common.email')} · {t('common.optional')}</label><input id="email" name="email" type="email" maxLength={160} className="field" dir="ltr" autoComplete="off" /></div>
        </div>
        <fieldset><legend className="label">{t('shop.gender')}</legend><div className="flex gap-3">
          {(['men', 'women'] as const).map((g) => <label key={g} className="flex-1 border hairline p-4 flex gap-3 items-center has-[:checked]:border-ink cursor-pointer"><input type="radio" name="gender" value={g} defaultChecked={g === 'men'} className="accent-[#111]" />{t(`common.${g}`)}</label>)}
        </div></fieldset>
        <fieldset><legend className="label">{t('measure.unit')}</legend><div className="flex gap-3">
          {(['cm', 'in'] as const).map((u) => <label key={u} className="border hairline px-4 py-2 flex gap-2 items-center has-[:checked]:border-ink cursor-pointer"><input type="radio" name="unit" value={u} defaultChecked={u === 'cm'} className="accent-[#111]" />{u}</label>)}
        </div></fieldset>
        <SourcePicker locale={locale} />
        <div><label className="label" htmlFor="notes">{t('shop.notes')} · {t('common.optional')}</label><textarea id="notes" name="notes" maxLength={2000} className="field min-h-20" /></div>
        <label className="flex gap-3 items-start text-sm"><input type="checkbox" name="consent" required className="accent-[#111] mt-1" />{t('shop.consent')}</label>
      </ActionForm>
    </div>
  );
}
