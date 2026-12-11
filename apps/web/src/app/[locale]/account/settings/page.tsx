import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { updateProfile } from '@/lib/actions/account';
import { resetAction } from '@/lib/actions/auth';
import { ActionForm } from '@/components/forms';

export default async function Settings({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const { data: p } = await sb.from('profiles').select('*').eq('id', v.id).single();
  return (
    <div className="max-w-xl">
      <h1 className="h-display text-4xl sm:text-5xl mb-8">{t('account.settings')}</h1>
      <ActionForm action={updateProfile} submit={t('common.save')} pendingLabel={t('common.saving')} className="space-y-5">
        <input type="hidden" name="locale" value={locale} />
        <div><label className="label" htmlFor="fn">{t('auth.fullName')}</label><input id="fn" name="full_name" defaultValue={p?.full_name ?? ''} className="field" /></div>
        <div><label className="label">{t('common.email')}</label><input value={p?.email ?? ''} disabled className="field bg-ivory" dir="ltr" /></div>
        <div><label className="label" htmlFor="ph">{t('common.phone')}</label><input id="ph" name="phone" defaultValue={p?.phone ?? ''} className="field" dir="ltr" /></div>
        <div className="grid grid-cols-2 gap-4">
          <div><label className="label" htmlFor="pl">{t('account.localePref')}</label><select id="pl" name="pref_locale" defaultValue={p?.locale} className="field"><option value="fr">Français</option><option value="ar">العربية</option><option value="en">English</option><option value="de">Deutsch</option></select></div>
          <div><label className="label" htmlFor="up">{t('account.unitPref')}</label><select id="up" name="unit_pref" defaultValue={p?.unit_pref} className="field"><option value="cm">cm</option><option value="in">inches</option></select></div>
        </div>
        <label className="flex gap-2 items-center text-sm"><input type="checkbox" name="marketing" defaultChecked={p?.marketing_consent} className="accent-[#111]" />{t('account.marketing')}</label>
      </ActionForm>
      <ActionForm action={resetAction} submit={t('staff.changePassword')} pendingLabel={t('common.saving')} className="mt-12 border-t hairline pt-6" resetOnOk>
        <h2 className="font-serif text-2xl mb-4">{t('staff.changePassword')}</h2>
        <input type="hidden" name="locale" value={locale} />
        <label className="label" htmlFor="npw">{t('staff.newPassword')}</label><input id="npw" name="password" type="password" minLength={8} required autoComplete="new-password" className="field" />
      </ActionForm>
      <section className="mt-12 border-t hairline pt-6"><h2 className="font-serif text-2xl">{t('account.deleteAccount')}</h2><p className="text-sm text-stone mt-2">{t('account.deleteAccountInfo')}</p></section>
    </div>
  );
}
