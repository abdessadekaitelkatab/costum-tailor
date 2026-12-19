import { dictionaries } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { PageTitle } from '@/components/ui';
export default async function Privacy({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  return <div className="container-x max-w-3xl"><PageTitle title={t('legal.privacyTitle')} /><p className="badge badge-demo mb-6">{t('legal.draft')}</p><div className="space-y-4">{dictionaries[locale].legal.privacy.map((p, i) => <p key={i}>{p}</p>)}</div></div>;
}
