import Link from 'next/link';
import { notFound } from 'next/navigation';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { OrderWorkspace } from '@/components/order-workspace';

export default async function WorkshopOrder({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const view = await OrderWorkspace({ sb, orderId: id, viewer: v, locale, area: 'workshop' });
  if (!view) notFound();
  return <><Link href={`/${locale}/workshop`} className="text-sm link-u text-stone">← {t('workshop.myOrders')}</Link><div className="mt-4">{view}</div></>;
}
