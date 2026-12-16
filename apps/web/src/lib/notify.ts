import 'server-only';
import { formatDate, formatMoney, receiptFileName, type Locale } from '@ct/shared';
import type { Sb } from './supabase/server';
import { SITE_URL } from './supabase/env';
import { sendWhatsAppTemplate, whatsappConfigured, type WaResult } from './whatsapp';

/** Automatic WhatsApp notices for one order (only when the WhatsApp Business API is configured). */
export async function notifyOrder(sb: Sb, orderId: string, kind: 'receipt' | 'fitting' | 'ready', locale: Locale = 'fr'): Promise<WaResult> {
  if (!whatsappConfigured()) return { sent: false, reason: 'not_configured' };
  const { data: o } = await sb.from('orders').select('order_number,receipt_token,fitting_at,total,amount_paid,amount_refunded,customer:profiles!orders_customer_id_fkey(full_name,phone)').eq('id', orderId).maybeSingle();
  if (!o) return { sent: false, reason: 'error', detail: 'order' };
  const c = (Array.isArray(o.customer) ? o.customer[0] : o.customer) as { full_name: string | null; phone: string | null } | null;
  const name = (c?.full_name ?? '').split(' ')[0] || 'client';
  // the receipt goes as a PDF document in the message itself, no link (person, 2026-12-16: "m3ah pdf direct without link")
  if (kind === 'receipt') return sendWhatsAppTemplate(c?.phone, 'ct_commande_recu', [name, o.order_number], {
    link: `${SITE_URL}/api/receipt/${o.receipt_token}?locale=${locale === 'en' || locale === 'de' ? locale : 'fr'}`,
    filename: receiptFileName(c?.full_name, o.order_number),
  });
  if (kind === 'fitting') {
    if (!o.fitting_at) return { sent: false, reason: 'error', detail: 'no fitting date' };
    const date = formatDate(o.fitting_at, locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });
    return sendWhatsAppTemplate(c?.phone, 'ct_essayage', [name, o.order_number, date]);
  }
  const balance = formatMoney(Math.max(0, Number(o.total) - (Number(o.amount_paid) - Number(o.amount_refunded))), locale);
  return sendWhatsAppTemplate(c?.phone, 'ct_commande_prete', [name, o.order_number, balance]);
}
