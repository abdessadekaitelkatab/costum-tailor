import { dictionaries } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { PageTitle } from '@/components/ui';
export default async function Terms({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  return <div className="container-x max-w-3xl"><PageTitle title={t('legal.termsTitle')} /><p className="badge badge-demo mb-6">{t('legal.draft')}</p><ul className="space-y-4 list-disc ps-5">{dictionaries[locale].legal.terms.map((p, i) => <li key={i}>{p}</li>)}</ul></div>;
}
