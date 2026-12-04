import { formatDate, lt, makeT, type Locale } from '@ct/shared';
import { supabaseServer } from '@/lib/supabase/server';
import { getViewer } from '@/lib/auth';
import { loadOrderItems } from '@/components/order-parts';
import { newDoc, pdfResponse } from '@/lib/pdf';

const money = (n: number) => `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ | /g, ' ')} DH`;

/** Invoice PDF. RLS lets the customer who owns the order, and staff with payments access, read it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const v = await getViewer();
  if (!v) return new Response('Unauthorized', { status: 401 });
  const sb = (await supabaseServer())!;
  const { data: inv } = await sb.from('invoices').select('*').eq('id', id).maybeSingle();
  if (!inv) return new Response('Not found', { status: 404 });
  const [{ data: o }, items, { data: settings }] = await Promise.all([
    sb.from('orders').select('order_number,subtotal,discount,delivery_fee,total,amount_paid,amount_refunded,payment_method').eq('id', inv.order_id).single(),
    loadOrderItems(sb, inv.order_id),
    sb.from('settings').select('key,value').in('key', ['company', 'contact']),
  ]);
  if (!o) return new Response('Not found', { status: 404 });
  const locale: Locale = v.locale === 'en' ? 'en' : 'fr';
  const t = makeT(locale);
  const company = (settings?.find((s) => s.key === 'company')?.value ?? {}) as Record<string, string>;
  const contact = (settings?.find((s) => s.key === 'contact')?.value ?? {}) as Record<string, string>;
  const b = inv.billing as { name?: string; email?: string; phone?: string; address?: { line1?: string; city?: string } | null };
  const w = await newDoc(`${t('account.invoice')} ${inv.invoice_number}`);
  w.header([company.legal_name, company.address ?? contact.address].filter(Boolean).join(' · ') || t('brand.tagline'), `${t('account.invoice')} ${inv.invoice_number}`);
  const ids = [company.ice && `ICE ${company.ice}`, company.if_number && `IF ${company.if_number}`, company.rc && `RC ${company.rc}`, company.patente && `Patente ${company.patente}`].filter(Boolean).join(' · ');
  if (ids) w.text(ids, { size: 8, color: 'stone' });
  else w.text(locale === 'fr' ? 'Identifiants légaux de la société (ICE, IF, RC) non renseignés : document non valable comme facture fiscale tant qu’ils ne sont pas configurés.' : 'Company legal identifiers (ICE, IF, RC) not set: not a valid tax invoice until configured.', { size: 8, color: 'stone' });
  w.y -= 6;
  w.pairs([[t('common.date'), formatDate(inv.issued_at, locale)], ['N°', o.order_number], [t('admin.customer'), b.name ?? '-'], [t('common.email'), b.email ?? '-'], [t('common.phone'), b.phone ?? '-'], [t('checkout.address'), [b.address?.line1, b.address?.city].filter(Boolean).join(', ') || '-']]);
  w.title(t('admin.items'));
  w.table([t('common.name'), t('workshop.fabric'), t('common.quantity'), t('common.price'), t('common.total')],
    items.map((i) => [lt(i.product_snapshot.name, locale), i.fabric_snapshot.sku, String(i.quantity), money(i.unit_price), money(i.line_total)]), [0.36, 0.2, 0.1, 0.17, 0.17]);
  w.pairs([[locale === 'fr' ? 'Sous-total' : 'Subtotal', money(o.subtotal)], [t('checkout.fee'), money(o.delivery_fee)], ['Remise / Discount', money(o.discount)], [t('common.total'), money(inv.total)], [t('account.paid'), money(o.amount_paid - o.amount_refunded)], [t('account.remaining'), money(Math.max(0, o.total - (o.amount_paid - o.amount_refunded)))]]);
  w.text(Number(inv.tax_amount) > 0 ? `TVA: ${money(inv.tax_amount)}` : (locale === 'fr' ? 'Montants en dirhams (MAD). Ventilation de la TVA à configurer avec votre comptable.' : 'Amounts in Moroccan dirhams (MAD). VAT breakdown to be configured with your accountant.'), { size: 8, color: 'stone' });
  w.footer(`COSTUM TAILOR · ${inv.invoice_number}`);
  return pdfResponse(await w.bytes(), `${inv.invoice_number}.pdf`);
}
