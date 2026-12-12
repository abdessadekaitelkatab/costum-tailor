'use server';
import { makeT, type Locale } from '@ct/shared';
import { supabaseServer } from '../supabase/server';
import { SITE_URL } from '../supabase/env';
import { receiptPdf, type ReceiptData } from '../receipt';
import { emailConfigured, sendEmail } from '../email';
import { notifyOrder } from '../notify';

export interface SendReceiptResult { error?: string; email: 'sent' | 'manual' | 'none' | 'failed'; waSent: boolean; to?: string; subject: string; body: string }

/** One click after an order: the receipt goes to the client's email (PDF attached, when SMTP is set up) and WhatsApp
 *  (automatic when the WhatsApp Business API is set up). What could not be sent automatically is returned so the
 *  page can open the staff's own email app / WhatsApp chat, pre-filled. */
export async function sendReceiptToClient(locale: Locale, orderId: string): Promise<SendReceiptResult> {
  const t = makeT(locale);
  const empty = { email: 'none' as const, waSent: false, subject: '', body: '' };
  const sb = await supabaseServer(); if (!sb) return { ...empty, error: t('common.notConfigured') };
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return { ...empty, error: t('common.error') };
  const { data: allowed } = await sb.rpc('has_permission', { p: 'orders.manage' });
  if (!allowed) return { ...empty, error: t('err.not_allowed') };
  const { data: o } = await sb.from('orders').select('order_number,receipt_token,customer:profiles!orders_customer_id_fkey(full_name,email)').eq('id', orderId).maybeSingle();
  if (!o) return { ...empty, error: t('common.error') };
  const c = (Array.isArray(o.customer) ? o.customer[0] : o.customer) as { full_name: string | null; email: string | null } | null;
  const name = (c?.full_name ?? '').split(' ')[0];
  const link = `${SITE_URL}/api/receipt/${o.receipt_token}`;
  const subject = t('shop.mailSubject', { order: o.order_number });
  const body = t('shop.mailBody', { name, order: o.order_number, link });
  const wa = await notifyOrder(sb, orderId, 'receipt', locale);
  const email = c?.email?.trim();
  if (!email) return { email: 'none', waSent: wa.sent, subject, body };
  if (!emailConfigured()) return { email: 'manual', waSent: wa.sent, to: email, subject, body };
  const { data } = await sb.rpc('order_receipt', { p_token: o.receipt_token });
  if (!data) return { email: 'manual', waSent: wa.sent, to: email, subject, body };
  const pdf = new Uint8Array(await (await receiptPdf(data as ReceiptData, locale === 'en' || locale === 'de' ? locale : 'fr')).arrayBuffer());
  const r = await sendEmail(email, subject, body, [{ filename: `recu-${o.order_number}.pdf`, content: pdf, contentType: 'application/pdf' }]);
  return { email: r.sent ? 'sent' : 'failed', waSent: wa.sent, to: email, subject, body };
}
