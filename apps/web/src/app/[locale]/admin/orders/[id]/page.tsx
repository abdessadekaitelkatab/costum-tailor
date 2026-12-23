import { notFound } from 'next/navigation';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { OrderWorkspace } from '@/components/order-workspace';

export default async function AdminOrder({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ new?: string; wa?: string; added?: string; edited?: string; nonum?: string }> }) {
  const { new: fresh, wa, added, edited, nonum } = await searchParams;
  const { locale } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await requirePermission(locale, 'orders.view_all');
  const sb = (await supabaseServer())!;
  const view = await OrderWorkspace({ sb, orderId: id, viewer: v, locale, area: 'admin', fresh: fresh === '1', waSent: wa === '1', added: added === '1', edited: edited === 'updated' || edited === 'kept' || edited === 'new' ? edited : null, noNumber: nonum === '1' });
  if (!view) notFound();
  return view;
}
