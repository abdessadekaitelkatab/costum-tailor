import { i18n } from '@/lib/i18n';
import { getViewer } from '@/lib/auth';
import { BagView } from '@/components/bag-view';
import { NotConfigured, PageTitle } from '@/components/ui';
export default async function Bag({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await getViewer();
  return <div className="container-x"><PageTitle title={t('bag.title')} /><NotConfigured locale={locale} /><BagView locale={locale} signedIn={Boolean(v)} /></div>;
}
