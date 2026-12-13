import { notFound, redirect } from 'next/navigation';
import { i18n } from '@/lib/i18n';
import { can, requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';

/** Target of the QR label sewn / pinned on the garment: opens the order in the right space for whoever scans it. */
export default async function Scan({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await requireViewer(locale, `/${locale}/scan/${id}`);
  if (can(v, 'orders.view_all')) redirect(`/${locale}/admin/orders/${id}`);
  if (can(v, 'workshop.access')) redirect(`/${locale}/workshop/orders/${id}`);
  // client pages are addressed by order number
  const sb = await supabaseServer();
  const { data: o } = sb ? await sb.from('orders').select('order_number').eq('id', id).maybeSingle() : { data: null };
  redirect(o ? `/${locale}/account/orders/${encodeURIComponent(o.order_number)}` : `/${locale}/account`);
}
