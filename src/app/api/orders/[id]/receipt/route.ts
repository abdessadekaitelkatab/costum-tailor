import type { Locale } from '@ct/shared';
import { supabaseServer } from '@/lib/supabase/server';
import { getViewer } from '@/lib/auth';
import { receiptPdf, type ReceiptData } from '@/lib/receipt';

/** Order receipt (bon de commande). RLS decides who may read the order: the client who owns it, or staff who can see it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const v = await getViewer();
  if (!v) return new Response('Unauthorized', { status: 401 });
  const sb = (await supabaseServer())!;
  const { data: o } = await sb.from('orders').select('receipt_token').eq('id', id).maybeSingle();
  if (!o) return new Response('Not found', { status: 404 });
  const { data } = await sb.rpc('order_receipt', { p_token: o.receipt_token });
  if (!data) return new Response('Not found', { status: 404 });
  const q = new URL(req.url).searchParams.get('locale');
  const locale: Locale = q === 'en' || q === 'de' ? q : 'fr';
  return receiptPdf(data as ReceiptData, locale, new URL(req.url).searchParams.get('dl') === '1');
}
