import type { Locale } from '@ct/shared';
import { supabaseServer } from '@/lib/supabase/server';
import { receiptPdf, type ReceiptData } from '@/lib/receipt';

/** Public receipt link sent to the client on WhatsApp: the long random token is the only key (no account needed). */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response('Not found', { status: 404 });
  const sb = await supabaseServer();
  if (!sb) return new Response('Not configured', { status: 503 });
  const { data } = await sb.rpc('order_receipt', { p_token: token });
  if (!data) return new Response('Not found', { status: 404 });
  const q = new URL(req.url).searchParams.get('locale');
  const locale: Locale = q === 'en' || q === 'de' ? q : 'fr';
  return receiptPdf(data as ReceiptData, locale, new URL(req.url).searchParams.get('dl') === '1');
}
