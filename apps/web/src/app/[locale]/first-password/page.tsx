import { redirect } from 'next/navigation';
import { i18n } from '@/lib/i18n';
import { can, requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { firstPassword } from '@/lib/actions/access';
import { ActionForm } from '@/components/forms';

/** Team accounts created with a temporary password land here until they choose their own. */
export default async function FirstPassword({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await requireViewer(locale, `/${locale}/first-password`);
  const sb = (await supabaseServer())!;
  const home = can(v, 'workshop.access') && !can(v, 'orders.view_all') ? `/${locale}/workshop` : `/${locale}/admin`;
  const { data: must } = await sb.rpc('must_change_password');
  if (!must) redirect(v.isStaff ? home : `/${locale}/account`);
  return (
    <div className="container-x py-16 max-w-md">
      <p className="eyebrow">COSTUM TAILOR</p>
      <h1 className="h-display text-4xl mt-1">{t('pw.title')}</h1>
      <p className="text-stone text-sm mt-3">{t('pw.lead')}</p>
      <ActionForm action={firstPassword} submit={t('pw.save')} pendingLabel={t('common.saving')} className="mt-8">
        <input type="hidden" name="locale" value={locale} /><input type="hidden" name="next" value={home} />
        <label className="label" htmlFor="pw1">{t('pw.label')}</label>
        <input id="pw1" name="password" type="password" autoComplete="new-password" required minLength={8} className="field" />
        <label className="label mt-3" htmlFor="pw2">{t('pw.confirm')}</label>
        <input id="pw2" name="confirm" type="password" autoComplete="new-password" required minLength={8} className="field" />
      </ActionForm>
    </div>
  );
}
