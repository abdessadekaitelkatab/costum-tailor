import 'server-only';
import { formatDate, lt, type Locale, type LText } from '@ct/shared';
import { newDoc, pdfResponse } from '@/lib/pdf';
import { SITE_URL } from '@/lib/supabase/env';

type L = LText | null;
export interface ReceiptData {
  order: { order_number: string; created_at: string; fitting_at: string | null; due_at: string | null; estimated_completion: string | null; subtotal: number; discount: number; delivery_fee: number; total: number; paid: number; payment_method: string; delivery_method: string; delivery_address: { line1?: string; city?: string } | null; customer_notes: string | null };
  customer: { full_name: string | null; phone: string | null; email: string | null; claim_code: string | null };
  items: { product: L; parts: string[]; fabric: L; sku: string | null; quantity: number; line_total: number; profile: string | null; details: { part: string; code?: string; option: L; value: L; text: string | null }[] }[];
  company: Record<string, string>; contact: Record<string, string>;
}

const money = (n: number) => `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[  ]/g, ' ')} DH`;
const PARTS = ['jacket', 'trousers', 'waistcoat', 'shirt', 'extras'] as const;
/** The client's receipt keeps only the main lines of the paper receipt; every other detail stays on the workshop sheet. */
const ON_RECEIPT = new Set(['jacket_closure', 'jacket_buttons', 'lapel', 'vent', 'pockets', 'trouser_front', 'trouser_front_pocket', 'trouser_back_pocket', 'trouser_hem', 'trouser_lining', 'waistcoat_style', 'monogram']);
const PART_FR: Record<string, string> = { jacket: 'Veste', trousers: 'Pantalon', waistcoat: 'Gilet', shirt: 'Chemise', extras: 'Finitions' };
const PART_EN: Record<string, string> = { jacket: 'Jacket', trousers: 'Trousers', waistcoat: 'Waistcoat', shirt: 'Shirt', extras: 'Finishing' };

/** The workshop's order receipt, laid out like the paper one (client, garment details per piece, dates, total / advance / balance). */
export async function receiptPdf(d: ReceiptData, locale: Locale) {
  const fr = locale !== 'en';
  const loc: Locale = fr ? 'fr' : 'en';
  const o = d.order, c = d.customer;
  const day = (iso: string | null) => (iso ? formatDate(iso, loc, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Casablanca' }) : '-');
  const dayTime = (iso: string | null) => (iso ? `${day(iso)}  ${formatDate(iso, loc, { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' })}` : '-');
  const title = fr ? 'Bon de commande' : 'Order receipt';

  const w = await newDoc(`${title} ${o.order_number}`);
  w.header([d.company.legal_name, d.company.address ?? d.contact.address, d.contact.phone].filter(Boolean).join(' · ') || 'Tailleur sur mesure', `${title} N° ${o.order_number}`);

  w.boxes([[fr ? 'Client' : 'Client', c.full_name ?? '-'], [fr ? 'Téléphone' : 'Phone', c.phone ?? '-'], [fr ? 'Remise' : 'Handover',
    o.delivery_method === 'delivery' ? `${fr ? 'Livraison' : 'Delivery'} · ${[o.delivery_address?.city].filter(Boolean).join('')}` : (fr ? 'Retrait en boutique' : 'Pickup')]], { size: 10.5 });
  if (o.delivery_method === 'delivery' && o.delivery_address?.line1) w.text(`${fr ? 'Adresse' : 'Address'} : ${o.delivery_address.line1}, ${o.delivery_address.city ?? ''}`, { size: 9 });

  for (const it of d.items) {
    w.y -= 4;
    w.title(`${lt(it.product, loc)}${it.quantity > 1 ? ` x${it.quantity}` : ''}  ·  ${money(it.line_total)}`);
    w.line(fr ? 'Tissu' : 'Fabric', `${lt(it.fabric, loc)}${it.sku ? ` (${it.sku})` : ''}`);
    for (const part of PARTS) {
      const rows = it.details.filter((x) => x.part === part && (x.text || x.value) && (!x.code || ON_RECEIPT.has(x.code)));
      if (!rows.length) continue;
      w.line((fr ? PART_FR : PART_EN)[part], rows.map((x) => `${lt(x.option, loc)} : ${x.text ?? lt(x.value, loc)}`).join('  /  '));
    }
    if (it.profile) w.line(fr ? 'Mesures' : 'Measurements', it.profile);
  }
  if (o.customer_notes) { w.y -= 2; w.line(fr ? 'Notes' : 'Notes', o.customer_notes); }

  w.y -= 6;
  w.boxes([[fr ? 'Date de commande' : 'Order date', day(o.created_at)], [fr ? 'Date d’essai' : 'Fitting', dayTime(o.fitting_at)],
    [fr ? 'Échéance / livraison' : 'Due / delivery', o.due_at ? dayTime(o.due_at) : day(o.estimated_completion)]], { size: 10 });
  const rest = Math.max(0, Number(o.total) - Number(o.paid));
  w.boxes([['Total', money(o.total)], [fr ? 'Avance' : 'Advance', money(o.paid)], [fr ? 'Reste' : 'Balance', money(rest)]], { size: 15, height: 48, dark: 2 });
  const extra = [Number(o.delivery_fee) ? `${fr ? 'Livraison' : 'Delivery'} ${money(o.delivery_fee)}` : '', Number(o.discount) ? `${fr ? 'Remise' : 'Discount'} -${money(o.discount)}` : ''].filter(Boolean).join(' · ');
  if (extra) w.text(extra, { size: 8, color: 'stone' });

  if (c.claim_code) {
    w.title(fr ? 'Suivre votre commande en ligne' : 'Follow your order online');
    w.text(fr ? `Créez votre compte sur ${SITE_URL}, puis saisissez ce code dans "Mon compte" : vous verrez vos commandes, vos mesures et vos rendez-vous, et vous serez prévenu pour l'essayage et quand votre costume sera prêt.`
      : `Create your account on ${SITE_URL}, then enter this code in "My account" to see your orders, measurements and appointments.`, { size: 9 });
    w.y -= 12;
    w.text(c.claim_code.replace(/(.{5})/, '$1 '), { size: 16, bold: true });
    w.text(fr ? 'Code personnel : ne le partagez pas.' : 'Personal code: do not share it.', { size: 8, color: 'stone' });
  }
  w.y -= 18;
  w.ensure(50);
  const half = (w.w - 2 * w.m) / 2;
  w.text(fr ? 'Signature du client' : 'Client signature', { size: 8, color: 'stone' });
  w.y += 12;
  w.text(fr ? 'Cachet de l’atelier' : 'Workshop stamp', { size: 8, color: 'stone', x: w.m + half });
  w.y -= 34;
  w.text(fr ? 'Les vêtements sur mesure sont confectionnés à vos mesures et ne sont pas repris, sauf défaut de confection. Merci de présenter ce reçu au retrait. Ce reçu n’est pas une facture.'
    : 'Made-to-measure garments are cut to your measurements and are not returnable, except for workmanship defects. Please bring this receipt at pickup. This receipt is not an invoice.', { size: 7.5, color: 'stone' });
  w.footer(`COSTUM TAILOR · ${o.order_number}`);
  return pdfResponse(await w.bytes(), `recu-${o.order_number}.pdf`);
}
