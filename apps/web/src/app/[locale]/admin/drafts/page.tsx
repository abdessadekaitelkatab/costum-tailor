import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { DraftsPage } from '@/components/drafts';

/** The drafts are on the device: the page itself reads nothing from the database. */
export default async function Drafts({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await i18n(params);
  await requirePermission(locale, ['orders.manage', 'measurements.manage']);
  return <DraftsPage locale={locale} />;
}
