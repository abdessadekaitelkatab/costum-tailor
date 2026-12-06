import { formatDate, lt, makeT, type Locale } from '@ct/shared';
import { supabaseServer } from '@/lib/supabase/server';
import { getViewer } from '@/lib/auth';
import { loadOrderItems } from '@/components/order-parts';
import { newDoc, pdfResponse } from '@/lib/pdf';
import { SITE_URL } from '@/lib/supabase/env';

const money = (n: number) => `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ | /g, ' ')} DH`;

/** Order receipt (bon de commande) handed to the client. RLS: the client who owns the order, or staff who can see it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const v = await getViewer();
  if (!v) return new Response('Unauthorized', { status: 401 });
  const sb = (await supabaseServer())!;
  const { data: o } = await sb.from('orders').select('id,order_number,created_at,estimated_completion,subtotal,discount,delivery_fee,total,deposit_required,amount_paid,amount_refunded,payment_method,delivery_method,delivery_address,customer_notes,customer:profiles!orders_customer_id_fkey(full_name,phone,email,is_walk_in,claim_code)').eq('id', id).maybeSingle();
  if (!o) return new Response('Not found', { status: 404 });
  const q = new URL(req.url).searchParams.get('locale');
  const locale: Locale = q === 'en' ? 'en' : 'fr'; // standard PDF fonts cannot draw Arabic
  const t = makeT(locale);
  const fr = locale === 'fr';
  const [items, { data: appts }, { data: settings }] = await Promise.all([
    loadOrderItems(sb, o.id),
    sb.from('appointments').select('kind,starts_at,status').eq('order_id', o.id).in('status', ['booked', 'confirmed']).order('starts_at'),
    sb.from('settings').select('key,value').in('key', ['company', 'contact']),
  ]);
  const c = (Array.isArray(o.customer) ? o.customer[0] : o.customer) as { full_name: string | null; phone: string | null; email: string | null; is_walk_in: boolean; claim_code: string | null } | null;
  const company = (settings?.find((s) => s.key === 'company')?.value ?? {}) as Record<string, string>;
  const contact = (settings?.find((s) => s.key === 'contact')?.value ?? {}) as Record<string, string>;
  const paid = Number(o.amount_paid) - Number(o.amount_refunded);
  const addr = o.delivery_address as { line1?: string; city?: string } | null;
  const when = (iso: string) => formatDate(iso, locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });

  const title = fr ? 'Reçu de commande' : 'Order receipt';
  const w = await newDoc(`${title} ${o.order_number}`);
  w.header([company.legal_name, company.address ?? contact.address, contact.phone].filter(Boolean).join(' · ') || t('brand.tagline'), `${title} ${o.order_number}`);
  w.pairs([
    [t('common.date'), formatDate(o.created_at, locale)], [t('admin.customer'), c?.full_name ?? '-'],
    [t('common.phone'), c?.phone ?? '-'], [t('account.estimated'), o.estimated_completion ? formatDate(o.estimated_completion, locale) : '-'],
    [fr ? 'Remise' : 'Handover', o.delivery_method === 'delivery' ? `${fr ? 'Livraison' : 'Delivery'}: ${[addr?.line1, addr?.city].filter(Boolean).join(', ')}` : (fr ? 'Retrait en boutique' : 'Pickup in the shop')],
    [t('shop.payment'), t(`payment.${o.payment_method}` as 'payment.in_store')],
  ]);
  for (const it of items) {
    const p = it.product_snapshot, f = it.fabric_snapshot;
    w.title(`${lt(p.name, locale)}${it.quantity > 1 ? ` x${it.quantity}` : ''}`);
    w.pairs([
      [t('workshop.fabric'), `${lt(f.name, locale)} (${f.sku})`],
      ...it.customizations.filter((x) => !x.option_code.startsWith('monogram') || x.text_value).map((x) => [lt(x.option_name, locale), x.text_value ?? lt(x.value_name, locale)] as [string, string]),
      [t('measure.profiles'), it.snapshot?.profile_name ?? '-'],
      [t('common.price'), money(it.line_total)],
    ]);
  }
  w.title(fr ? 'Paiement' : 'Payment');
  w.pairs([
    [fr ? 'Sous-total' : 'Subtotal', money(o.subtotal)], [t('checkout.fee'), money(o.delivery_fee)],
    [fr ? 'Remise' : 'Discount', money(o.discount)], [t('common.total'), money(o.total)],
    [fr ? 'Acompte demandé' : 'Deposit required', money(o.deposit_required)], [t('account.paid'), money(paid)],
    [t('account.remaining'), money(Math.max(0, Number(o.total) - paid))], ['', ''],
  ]);
  if (appts && appts.length) {
    w.title(fr ? 'Rendez-vous' : 'Appointments');
    w.pairs(appts.map((a) => [t(`appt.${a.kind as 'fitting'}`), when(a.starts_at)] as [string, string]), 1);
  }
  if (c?.is_walk_in && c.claim_code) {
    w.title(fr ? 'Suivre votre commande en ligne' : 'Follow your order online');
    w.text(fr ? `Créez votre compte sur ${SITE_URL}, puis saisissez ce code dans "Mon compte" : vous verrez vos commandes, vos mesures et vos rendez-vous.`
      : `Create your account on ${SITE_URL}, then enter this code in "My account" to see your orders, measurements and appointments.`, { size: 9 });
    w.y -= 4;
    w.text(c.claim_code.replace(/(.{5})/, '$1 '), { size: 16, bold: true });
    w.text(fr ? 'Code personnel : ne le partagez pas.' : 'Personal code: do not share it.', { size: 8, color: 'stone' });
  }
  w.y -= 8;
  w.text(fr ? 'Les vêtements sur mesure sont confectionnés à vos mesures et ne sont pas repris, sauf défaut de confection. Ce reçu n’est pas une facture.'
    : 'Made-to-measure garments are cut to your measurements and are not returnable, except for workmanship defects. This receipt is not an invoice.', { size: 8, color: 'stone' });
  w.footer(`COSTUM TAILOR · ${o.order_number}`);
  return pdfResponse(await w.bytes(), `recu-${o.order_number}.pdf`);
}
