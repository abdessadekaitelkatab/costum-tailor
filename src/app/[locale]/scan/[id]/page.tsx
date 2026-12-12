import { notFound, redirect } from 'next/navigation';
import { i18n } from '@/lib/i18n';
import { can, requireViewer } from '@/lib/auth';

/** Target of the QR label sewn / pinned on the garment: opens the order in the right space for whoever scans it. */
export default async function Scan({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await requireViewer(locale, `/${locale}/scan/${id}`);
  if (can(v, 'orders.view_all')) redirect(`/${locale}/admin/orders/${id}`);
  if (can(v, 'workshop.access')) redirect(`/${locale}/workshop/orders/${id}`);
  redirect(`/${locale}/account/orders/${id}`);
}
