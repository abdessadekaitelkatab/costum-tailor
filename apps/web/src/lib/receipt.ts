import 'server-only';
import { formatDate, lt, type Locale, type LText, CLIENT_FABRIC_SKU } from '@ct/shared';
import { rgb } from 'pdf-lib';
import { newDoc, pdfResponse, safe } from '@/lib/pdf';
import { SITE_URL } from '@/lib/supabase/env';

type L = LText | null;
export interface ReceiptData {
  order: { order_number: string; created_at: string; fitting_at: string | null; due_at: string | null; estimated_completion: string | null; subtotal: number; discount: number; delivery_fee: number; total: number; paid: number; payment_method: string; delivery_method: string; delivery_address: { line1?: string; city?: string } | null; customer_notes: string | null;
    atelier?: string | null; service?: string | null; make?: string | null; retouche_lines?: { label: string; price: number }[] | null; group_label?: string | null };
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
const PART_DE: Record<string, string> = { jacket: 'Sakko', trousers: 'Hose', waistcoat: 'Weste', shirt: 'Hemd', extras: 'Feinheiten' };

/** The workshop's order receipt, laid out like the paper one (client, garment details per piece, dates, total / advance / balance). */
export async function receiptPdf(d: ReceiptData, locale: Locale, download = false) {
  const de = locale === 'de', fr = locale !== 'en' && !de;
  const loc: Locale = de ? 'de' : fr ? 'fr' : 'en';
  /** French, English or German text for the receipt (Arabic cannot be drawn with the standard PDF fonts: French is used). */
  const tr = (f: string, e: string, g: string) => (de ? g : fr ? f : e);
  const o = d.order, c = d.customer;
  const day = (iso: string | null) => (iso ? formatDate(iso, loc, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Casablanca' }) : '-');
  const dayTime = (iso: string | null) => (iso ? `${day(iso)}  ${formatDate(iso, loc, { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' })}` : '-');
  const retouche = o.service === 'retouche';
  const title = retouche ? tr('Bon de retouche', 'Alteration receipt', 'Änderungsbeleg') : tr('Bon de commande', 'Order receipt', 'Auftragsbeleg');
  const atelierName = o.atelier === 'casablanca' ? 'Casablanca' : o.atelier === 'agadir' ? 'Agadir' : '';
  const makeName = o.make === 'handmade' ? tr('Fait main', 'Hand made', 'Handarbeit') : o.make === 'machine' ? 'Machine' : '';

  const INK = rgb(0.067, 0.067, 0.067), IVORY = rgb(0.96, 0.95, 0.925), GOLD = rgb(0.71, 0.6, 0.44), STONE = rgb(0.5, 0.48, 0.45), LINE = rgb(0.86, 0.84, 0.8);
  const w = await newDoc(`${title} ${o.order_number}`);
  const P = w.page, M = 36, W = w.w, CW = W - 2 * M;
  // several pieces (or a long alteration list) make the page taller; it is trimmed to its content at the end
  const H = w.h + Math.max(0, d.items.length - 2) * 170 + Math.max(0, (o.retouche_lines?.length ?? 0) - 12) * 16;
  if (H > w.h) P.setSize(W, H);
  const txt = (s: string, x: number, y: number, size: number, f = w.font, color = INK) => P.drawText(safe(s), { x, y, size, font: f, color });
  const right = (s: string, xr: number, y: number, size: number, f = w.font, color = INK) => txt(s, xr - f.widthOfTextAtSize(safe(s), size), y, size, f, color);
  const rule = (y: number, color = LINE, t = 0.6) => P.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: t, color });
  const label = (s: string, x: number, y: number, color = STONE) => txt(s.toUpperCase(), x, y, 6.5, w.font, color);
  const wrap = (s: string, size: number, maxW: number) => {
    const out: string[] = []; let line = '';
    for (const word of safe(s).split(' ')) { const t2 = line ? `${line} ${word}` : word; if (w.font.widthOfTextAtSize(t2, size) > maxW && line) { out.push(line); line = word; } else line = t2; }
    if (line) out.push(line); return out;
  };

  // header band
  const top = H;
  P.drawRectangle({ x: 0, y: top - 74, width: W, height: 74, color: INK });
  txt('COSTUM', M, top - 40, 20, w.serif, IVORY);
  txt('TAILOR', M + w.serif.widthOfTextAtSize('COSTUM ', 20), top - 40, 20, w.serif, GOLD);
  txt([d.company.address ?? d.contact.address, d.contact.phone].filter(Boolean).join('  ·  ') || tr('Tailleur sur mesure', 'Bespoke tailor', 'Maßschneider'), M, top - 56, 7.5, w.font, rgb(0.75, 0.73, 0.7));
  right(`${title}${atelierName ? `  ·  ${tr('Atelier', 'Workshop', 'Werkstatt')} ${atelierName}` : ''}`.toUpperCase(), W - M, top - 30, 7, w.font, GOLD);
  right(`N° ${o.order_number}`, W - M, top - 46, 14, w.bold, IVORY);
  right(day(o.created_at), W - M, top - 60, 7.5, w.font, rgb(0.75, 0.73, 0.7));
  let y = top - 74 - 22;

  // client strip
  const third = CW / 3;
  const cells: [string, string][] = [[tr('Client', 'Client', 'Kunde'), c.full_name ?? '-'], [tr('Téléphone', 'Phone', 'Telefon'), c.phone ?? '-'],
    [tr('Remise', 'Handover', 'Übergabe'), o.delivery_method === 'delivery' ? `${tr('Livraison', 'Delivery', 'Lieferung')}${o.delivery_address?.city ? ` · ${o.delivery_address.city}` : ''}` : tr('Retrait en boutique', 'Pickup in shop', 'Abholung im Geschäft')]];
  cells.forEach(([k, v], i) => { label(k, M + i * third, y); txt(v, M + i * third, y - 13, 10, w.bold); });
  y -= 22;
  if (o.delivery_method === 'delivery' && o.delivery_address?.line1) { txt(`${tr('Adresse', 'Address', 'Adresse')} : ${o.delivery_address.line1}`, M, y - 4, 8.5, w.font, STONE); y -= 12; }
  if (o.group_label) { txt(`${tr('Groupe', 'Group', 'Gruppe')} : ${o.group_label}`, M, y - 4, 8.5, w.bold, GOLD); y -= 12; }
  y -= 6; rule(y); y -= 18;

  // garments
  const LW = 72;
  if (retouche) {
    txt(tr('Retouche', 'Alteration', 'Änderung'), M, y, 12, w.serif);
    y -= 16;
    for (const ln of o.retouche_lines ?? []) {
      const lines = wrap(ln.label, 9, CW - LW - 90);
      lines.forEach((l, j) => txt(l, M + 10, y - j * 11, 9));
      right(money(ln.price), W - M, y, 9.5, w.bold);
      P.drawCircle({ x: M + 3, y: y + 3, size: 1.2, color: GOLD });
      y -= lines.length * 11 + 5;
    }
    y -= 6;
  }
  for (const it of d.items) {
    txt(`${lt(it.product, loc)}${it.quantity > 1 ? `  x${it.quantity}` : ''}`, M, y, 12, w.serif);
    right(money(it.line_total), W - M, y, 10.5, w.bold);
    y -= 16;
    const rows: [string, string][] = [[tr('Tissu', 'Fabric', 'Stoff'), `${lt(it.fabric, loc)}${it.sku && it.sku !== CLIENT_FABRIC_SKU ? ` (${it.sku})` : ''}`]];
    if (makeName) rows.push([tr('Fabrication', 'Make', 'Fertigung'), makeName]);
    for (const part of PARTS) {
      const xs = it.details.filter((x) => x.part === part && (x.text || x.value) && (!x.code || ON_RECEIPT.has(x.code)));
      if (xs.length) rows.push([(de ? PART_DE : fr ? PART_FR : PART_EN)[part], xs.map((x) => `${lt(x.option, loc)} : ${x.text ?? lt(x.value, loc)}`).join('  ·  ')]);
    }
    for (const [k, v] of rows) {
      label(k, M, y + 1, GOLD);
      const lines = wrap(v, 8.5, CW - LW);
      lines.forEach((l, j) => txt(l, M + LW, y - j * 11, 8.5));
      y -= lines.length * 11 + 4;
    }
    y -= 6;
  }
  if (o.customer_notes) { label(tr('Notes', 'Notes', 'Notizen'), M, y + 1, GOLD); const ls = wrap(o.customer_notes, 8.5, CW - LW); ls.forEach((l, j) => txt(l, M + LW, y - j * 11, 8.5)); y -= ls.length * 11 + 4; }
  rule(y + 4); y -= 14;

  // dates + money in one block
  const dates: [string, string][] = [[tr('Commande', 'Order', 'Bestellung'), day(o.created_at)], [tr('Date d’essai', 'Fitting', 'Anprobe'), dayTime(o.fitting_at)],
    [tr('Date d’échéance', 'Due date', 'Fälligkeit'), o.due_at ? dayTime(o.due_at) : day(o.estimated_completion)]];
  dates.forEach(([k, v], i) => { label(k, M + i * third, y); txt(v, M + i * third, y - 13, 9.5, w.bold); });
  y -= 30;
  const rest = Math.max(0, Number(o.total) - Number(o.paid));
  const bh = 40;
  P.drawRectangle({ x: M, y: y - bh, width: CW, height: bh, borderColor: LINE, borderWidth: 0.6 });
  P.drawRectangle({ x: M + 2 * third, y: y - bh, width: third, height: bh, color: INK });
  ([[tr('Total', 'Total', 'Gesamt'), money(o.total)], [tr('Avance', 'Advance', 'Anzahlung'), money(o.paid)], [tr('Reste à payer', 'Balance', 'Restbetrag'), money(rest)]] as [string, string][]).forEach(([k, v], i) => {
    const x = M + i * third + 12, dark = i === 2;
    label(k, x, y - 13, dark ? GOLD : STONE);
    txt(v, x, y - 31, 13, w.bold, dark ? IVORY : INK);
    if (i === 1) P.drawLine({ start: { x: M + third, y: y - bh + 8 }, end: { x: M + third, y: y - 8 }, thickness: 0.6, color: LINE });
  });
  y -= bh + 8;
  const extra = [Number(o.delivery_fee) ? `${tr('Livraison', 'Delivery', 'Lieferung')} ${money(o.delivery_fee)}` : '', Number(o.discount) ? `${tr('Remise', 'Discount', 'Rabatt')} -${money(o.discount)}` : ''].filter(Boolean).join('  ·  ');
  if (extra) { txt(extra, M, y - 4, 7.5, w.font, STONE); y -= 10; }
  y -= 10;

  // online follow-up
  if (c.claim_code) {
    const code = c.claim_code.replace(/(.{5})/, '$1 ');
    const codeW = w.bold.widthOfTextAtSize(code, 14) + 24;
    const lines = wrap(tr(`Suivez votre commande en ligne : créez votre compte sur ${SITE_URL.replace(/^https?:\/\//, '')} et saisissez ce code dans "Mon compte".`,
      `Follow your order online: create your account on ${SITE_URL.replace(/^https?:\/\//, '')} and enter this code in "My account".`,
      `Verfolgen Sie Ihre Bestellung online: Erstellen Sie Ihr Konto auf ${SITE_URL.replace(/^https?:\/\//, '')} und geben Sie diesen Code unter "Mein Konto" ein.`), 8, CW - codeW - 28);
    const hgt = Math.max(36, lines.length * 10 + 16);
    P.drawRectangle({ x: M, y: y - hgt, width: CW, height: hgt, color: rgb(0.965, 0.95, 0.925) });
    lines.forEach((l, j) => txt(l, M + 12, y - 15 - j * 10, 8));
    P.drawRectangle({ x: W - M - codeW - 10, y: y - hgt + 8, width: codeW, height: hgt - 16, borderColor: GOLD, borderWidth: 0.8, color: rgb(1, 1, 1) });
    txt(code, W - M - codeW - 10 + 12, y - hgt / 2 - 5, 14, w.bold);
    y -= hgt + 14;
  }

  // signatures
  y -= 22;
  P.drawLine({ start: { x: M, y }, end: { x: M + 180, y }, thickness: 0.5, color: STONE });
  P.drawLine({ start: { x: W - M - 180, y }, end: { x: W - M, y }, thickness: 0.5, color: STONE });
  label(tr('Signature du client', 'Client signature', 'Unterschrift des Kunden'), M, y - 10);
  label(tr('Cachet de l’atelier', 'Workshop stamp', 'Stempel der Werkstatt'), W - M - 180, y - 10);
  y -= 26;
  const legal = wrap(retouche
    ? tr('Retouches faites sur vos vêtements : merci de les vérifier au retrait. Présentez ce reçu au retrait. Ce reçu n’est pas une facture.',
      'Alterations made on your garments: please check them at pickup. Bring this receipt at pickup. This receipt is not an invoice.',
      'Änderungen an Ihrer Kleidung: Bitte prüfen Sie sie bei der Abholung. Bringen Sie diesen Beleg zur Abholung mit. Dieser Beleg ist keine Rechnung.')
    : tr('Vêtements confectionnés à vos mesures : non repris, sauf défaut de confection. Présentez ce reçu au retrait. Ce reçu n’est pas une facture.',
      'Garments made to your measurements: not returnable, except for workmanship defects. Bring this receipt at pickup. This receipt is not an invoice.',
      'Nach Ihren Maßen gefertigte Kleidung: keine Rücknahme, außer bei Verarbeitungsfehlern. Bringen Sie diesen Beleg zur Abholung mit. Dieser Beleg ist keine Rechnung.'), 6.5, CW);
  legal.forEach((l, j) => txt(l, M, y - j * 9, 6.5, w.font, STONE));
  y -= legal.length * 9 + 4;
  rule(y, LINE, 0.4);
  txt(`COSTUM TAILOR  ·  ${o.order_number}`, M, y - 11, 6.5, w.font, STONE);
  y -= 22;

  // trim the page to its content: no empty half page
  const bottom = Math.max(0, y);
  P.setMediaBox(0, bottom, W, H - bottom);
  P.setCropBox(0, bottom, W, H - bottom);
  return pdfResponse(await w.bytes(), `recu-${o.order_number}.pdf`, download);
}
