'use server';
import { makeT, receiptFileName, type Locale } from '@ct/shared';
import { supabaseServer } from '../supabase/server';
import { SITE_URL } from '../supabase/env';
import { receiptPdf, type ReceiptData } from '../receipt';
import { emailConfigured, sendEmail } from '../email';
import { notifyOrder } from '../notify';

export interface SendReceiptResult { error?: string; email: 'sent' | 'manual' | 'none' | 'failed'; to?: string; subject: string; body: string }

/** "Send the receipt by e-mail": sent by the server with the PDF attached when SMTP is set up. Otherwise the subject
 *  and text are returned so the page opens the staff's own e-mail app, pre-filled (an e-mail link cannot attach files). */
export async function sendReceiptToClient(locale: Locale, orderId: string): Promise<SendReceiptResult> {
  const t = makeT(locale);
  const empty = { email: 'none' as const, subject: '', body: '' };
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
  const email = c?.email?.trim();
  if (!email) return { email: 'none', subject, body };
  if (!emailConfigured()) return { email: 'manual', to: email, subject, body };
  const { data } = await sb.rpc('order_receipt', { p_token: o.receipt_token });
  if (!data) return { email: 'manual', to: email, subject, body };
  const pdf = new Uint8Array(await (await receiptPdf(data as ReceiptData, locale === 'en' || locale === 'de' ? locale : 'fr')).arrayBuffer());
  const r = await sendEmail(email, subject, t('files.mailBodyPdf', { name, order: o.order_number }), [{ filename: receiptFileName(c?.full_name, o.order_number), content: pdf, contentType: 'application/pdf' }]);
  return { email: r.sent ? 'sent' : 'failed', to: email, subject, body };
}

/** The receipt straight into the client's WhatsApp, as a PDF document in the message (WhatsApp Business API only). */
export async function sendReceiptWhatsApp(locale: Locale, orderId: string): Promise<{ sent: boolean }> {
  const sb = await supabaseServer(); if (!sb) return { sent: false };
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return { sent: false };
  const { data: allowed } = await sb.rpc('has_permission', { p: 'orders.manage' });
  if (!allowed) return { sent: false };
  const r = await notifyOrder(sb, orderId, 'receipt', locale);
  return { sent: r.sent };
}
