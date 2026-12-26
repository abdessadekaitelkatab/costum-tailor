import 'server-only';
import { catalogueModel, catalogueNo, catalogueTitle, formatDate, formatForeign, lt, receiptFileName, type Locale, type LText, CLIENT_FABRIC_SKU } from '@ct/shared';
import { rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { CREST_JPG_BASE64, CREST_JPG_HEIGHT, CREST_JPG_WIDTH } from '@/lib/receipt-logo';
import { newDoc, pdfResponse, safe } from '@/lib/pdf';
import { SITE_URL } from '@/lib/supabase/env';
import { cataloguePhotoBytes } from '@/lib/catalogue-order';

type L = LText | null;
export interface ReceiptData {
  order: { order_number: string; created_at: string; fitting_at: string | null; due_at: string | null; estimated_completion: string | null; subtotal: number; discount: number; delivery_fee: number; total: number; paid: number; payment_method: string; delivery_method: string; delivery_address: { line1?: string; city?: string } | null; customer_notes: string | null; token?: string;
    atelier?: string | null; service?: string | null; make?: string | null; retouche_lines?: { label: string; price: number }[] | null; group_label?: string | null };
  customer: { full_name: string | null; phone: string | null; email: string | null; claim_code: string | null };
  items: { product: L; parts: string[]; fabric: L; sku: string | null; quantity: number; line_total: number; /** number of the printed catalogue ("v2-33") */ catalog_model?: string | null; profile: string | null; details: { part: string; code?: string; option: L; value: L; text: string | null }[] }[];
  company: Record<string, string>; contact: Record<string, string>;
  /** staff member who took the order */ taken_by?: string | null;
  /** payments received (advance, balance), oldest first */ payments?: { amount: number; method: string; kind: string; at: string; /** what was given, when not in dirhams */ received_currency?: string | null; received_amount?: number | null }[];
  /** address / phone of the order's workshop (Réglages) */ atelier_contact?: { address?: string; phone?: string; whatsapp?: string };
}

/** How a payment was made, as read in "2 000 DH en espèces le 13/12/2026" (FR, EN, DE). */
const METHOD: Record<string, [string, string, string]> = {
  cash: ['en espèces', 'in cash', 'bar'], card_terminal: ['par carte (TPE)', 'by card', 'mit Karte'], bank_transfer: ['par virement', 'by bank transfer', 'per Überweisung'],
  cheque: ['par chèque', 'by cheque', 'per Scheck'], in_store: ['en boutique', 'in the shop', 'im Geschäft'], cash_on_delivery: ['à la livraison', 'on delivery', 'bei Lieferung'],
  cmi: ['par carte (CMI)', 'by card (CMI)', 'mit Karte (CMI)'], stripe: ['par carte', 'by card', 'mit Karte'], manual: ['', '', ''],
};

const money = (n: number) => `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[  ]/g, ' ')} DH`;

/** The workshop's order receipt, laid out like the paper one (client, garment + fabric per piece, dates, total / advance / balance). */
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
  const PH = 150;   // photo of a catalogue model, under its title
  const withPhoto = d.items.filter((it) => catalogueModel(it.catalog_model)).length;
  const H = w.h + Math.max(0, d.items.length - 2) * 170 + withPhoto * (PH + 12) + Math.max(0, (o.retouche_lines?.length ?? 0) - 12) * 16;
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

  // header band: crest on the left, receipt number + the workshop's address on the right
  const top = H, HB = 104;
  P.drawRectangle({ x: 0, y: top - HB, width: W, height: HB, color: INK });
  const crest = await w.doc.embedJpg(Buffer.from(CREST_JPG_BASE64, 'base64'));
  const ch = 88, cw = ch * CREST_JPG_WIDTH / CREST_JPG_HEIGHT;
  P.drawImage(crest, { x: M - 6, y: top - HB + (HB - ch) / 2, width: cw, height: ch });
  const LIGHT = rgb(0.75, 0.73, 0.7);
  right(`${title}${atelierName ? `  ·  ${tr('Atelier', 'Workshop', 'Werkstatt')} ${atelierName}` : ''}`.toUpperCase(), W - M, top - 30, 7, w.font, GOLD);
  right(`N° ${o.order_number}`, W - M, top - 47, 14, w.bold, IVORY);
  right(day(o.created_at), W - M, top - 61, 7.5, w.font, LIGHT);
  const ac = d.atelier_contact ?? {};
  const shopAddr = (ac.address || d.company.address || d.contact.address || '').replace(/\s*\n\s*/g, ', ');
  const shopPhone = ac.phone || d.contact.phone || '';
  const shopLines = [shopAddr, [shopPhone && `${tr('Tél.', 'Tel.', 'Tel.')} ${shopPhone}`, ac.whatsapp && ac.whatsapp !== shopPhone ? `WhatsApp ${ac.whatsapp}` : ''].filter(Boolean).join('  ·  ')]
    .filter(Boolean).flatMap((l) => wrap(l, 7, W - 2 * M - cw - 30)).slice(0, 3);
  shopLines.forEach((l, j) => right(l, W - M, top - 76 - j * 9.5, 7, w.font, LIGHT));
  let y = top - HB - 22;

  // client strip
  const third = CW / 3;
  const cells: [string, string][] = [[tr('Client', 'Client', 'Kunde'), c.full_name ?? '-'], [tr('Téléphone', 'Phone', 'Telefon'), c.phone ?? '-'],
    [tr('Remise', 'Handover', 'Übergabe'), o.delivery_method === 'delivery' ? `${tr('Livraison', 'Delivery', 'Lieferung')}${o.delivery_address?.city ? ` · ${o.delivery_address.city}` : ''}` : tr('Retrait en boutique', 'Pickup in shop', 'Abholung im Geschäft')]];
  if (d.taken_by) cells.push([tr('Pris par', 'Taken by', 'Aufgenommen von'), d.taken_by]);
  const cellW = CW / cells.length;
  // long names go on two lines rather than being cut
  const wrapB = (s: string, size: number, maxW: number) => {
    const out: string[] = []; let line = '';
    for (const word of safe(s).split(' ')) { const t2 = line ? `${line} ${word}` : word; if (w.bold.widthOfTextAtSize(t2, size) > maxW && line) { out.push(line); line = word; } else line = t2; }
    if (line) out.push(line); return out.slice(0, 2);
  };
  const cellLines = cells.map(([, v]) => wrapB(v, 10, cellW - 10));
  cells.forEach(([k], i) => { label(k, M + i * cellW, y); cellLines[i].forEach((l, j) => txt(l, M + i * cellW, y - 13 - j * 12, 10, w.bold)); });
  y -= 22 + (Math.max(...cellLines.map((l) => l.length)) - 1) * 12;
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
    const model = catalogueModel(it.catalog_model);
    const name = model ? `${catalogueNo(model)}  ·  ${lt(catalogueTitle(model), loc)}` : lt(it.product, loc);
    txt(`${name}${it.quantity > 1 ? `  x${it.quantity}` : ''}`, M, y, 12, w.serif);
    right(money(it.line_total), W - M, y, 10.5, w.bold);
    y -= 16;
    const bytes = model ? await cataloguePhotoBytes(model, 'half', SITE_URL) : null;
    const photo = bytes ? await w.doc.embedJpg(bytes) : null;
    const top0 = y, IW = photo ? PH * photo.width / photo.height + 18 : 0;
    if (photo) P.drawImage(photo, { x: M, y: y - PH + 8, width: IW - 18, height: PH });
    const rows: [string, string][] = [[tr('Tissu', 'Fabric', 'Stoff'), `${lt(it.fabric, loc)}${it.sku && it.sku !== CLIENT_FABRIC_SKU ? ` (${it.sku})` : ''}`]];
    if (makeName) rows.push([tr('Fabrication', 'Make', 'Fertigung'), makeName]);
    // style details (Veste / Pantalon options) stay on the workshop sheet only, not on the client's receipt
    for (const [k, v] of rows) {
      label(k, M + IW, y + 1, GOLD);
      const lines = wrap(v, 8.5, CW - LW - IW);
      lines.forEach((l, j) => txt(l, M + IW + LW, y - j * 11, 8.5));
      y -= lines.length * 11 + 4;
    }
    if (photo) {
      wrap(tr('Photo : référence de style. Votre costume est confectionné à vos mesures, dans le tissu indiqué.', 'Photo: style reference. Your suit is made to your measurements, in the fabric stated.', 'Foto: Stilreferenz. Ihr Anzug wird nach Ihren Maßen im angegebenen Stoff gefertigt.'), 7, CW - IW)
        .forEach((l) => { txt(l, M + IW, y, 7, w.font, STONE); y -= 9; });
      y = Math.min(y, top0 - PH - 12);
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
  const pays = (d.payments ?? []).map((pm) => {
    const m = METHOD[pm.method]; const how = m ? (de ? m[2] : fr ? m[0] : m[1]) : pm.method;
    const got = pm.received_currency && pm.received_amount != null ? `${formatForeign(pm.received_amount, pm.received_currency).replace(/\s/g, ' ')} (${money(pm.amount)})` : money(pm.amount);
    return `${got}${how ? ` ${how}` : ''} ${tr('le', 'on', 'am')} ${formatDate(pm.at, loc, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Casablanca' })}`;
  });
  if (pays.length) {
    label(pays.length > 1 ? tr('Paiements reçus', 'Payments received', 'Erhaltene Zahlungen') : tr('Avance payée', 'Advance paid', 'Anzahlung bezahlt'), M, y - 4);
    const ls = wrap(pays.join('   ·   '), 8, CW - LW);
    ls.forEach((l, j) => txt(l, M + LW, y - 4 - j * 10, 8));
    y -= ls.length * 10 + 2;
  }
  y -= 10;

  // online follow-up: QR code to the tracking page, and the code that links a walk-in client to an account
  const site = SITE_URL.replace(/\/$/, '');
  const trackUrl = o.token ? `${site}/${loc}/suivi/${o.token}` : null;
  if (trackUrl || c.claim_code) {
    const qrS = trackUrl ? 66 : 0, pad = 10;
    const tw = CW - 24 - (qrS ? qrS + pad + 6 : 0);
    const head = trackUrl ? [tr('Suivez votre commande', 'Follow your order', 'Verfolgen Sie Ihre Bestellung'), ...wrap(tr('Scannez ce code avec votre téléphone : où en est votre commande, dates d’essai et de retrait, reste à payer.',
      'Scan this code with your phone: where your order stands, fitting and pickup dates, balance due.',
      'Scannen Sie diesen Code mit Ihrem Telefon: Stand Ihrer Bestellung, Anprobe- und Abholtermine, Restbetrag.'), 8.5, tw)] : [];
    const acct = c.claim_code ? wrap(tr(`Pour recevoir les nouvelles de votre commande, créez votre compte sur ${site.replace(/^https?:\/\//, '')} avec ce code :`,
      `To get news about your order, create your account on ${site.replace(/^https?:\/\//, '')} with this code:`,
      `Für Neuigkeiten zu Ihrer Bestellung erstellen Sie Ihr Konto auf ${site.replace(/^https?:\/\//, '')} mit diesem Code:`), 7.5, tw) : [];
    const code = c.claim_code ? c.claim_code.replace(/(.{5})/, '$1 ') : '';
    const textH = head.length * 11 + (acct.length ? 6 + acct.length * 9.5 + 26 : 0);
    const hgt = Math.max(qrS + 2 * pad, textH + 2 * pad);
    P.drawRectangle({ x: M, y: y - hgt, width: CW, height: hgt, color: rgb(0.965, 0.95, 0.925) });
    let ty = y - pad - 8;
    head.forEach((l, j) => (j === 0 ? txt(l, M + 12, ty, 11, w.serif) : txt(l, M + 12, ty - 4 - j * 11, 8.5)));
    if (head.length) ty -= 4;
    ty -= head.length * 11 + (head.length ? 6 : 0);
    acct.forEach((l, j) => txt(l, M + 12, ty - j * 9.5, 7.5, w.font, STONE));
    if (code) {
      ty -= acct.length * 9.5 + 4;
      const codeW = w.bold.widthOfTextAtSize(code, 13) + 20;
      P.drawRectangle({ x: M + 12, y: ty - 16, width: codeW, height: 22, borderColor: GOLD, borderWidth: 0.8, color: rgb(1, 1, 1) });
      txt(code, M + 22, ty - 9.5, 13, w.bold);
    }
    if (trackUrl) {
      const qr = QRCode.create(trackUrl, { errorCorrectionLevel: 'M' });
      const n = qr.modules.size, cell = (qrS - 8) / n, qx = W - M - pad - qrS, qy = y - pad - qrS;
      P.drawRectangle({ x: qx, y: qy, width: qrS, height: qrS, color: rgb(1, 1, 1) });
      for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) {
        if (qr.modules.get(r, k)) P.drawRectangle({ x: qx + 4 + k * cell, y: qy + 4 + (n - 1 - r) * cell, width: cell + 0.05, height: cell + 0.05, color: INK });
      }
    }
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
  return pdfResponse(await w.bytes(), receiptFileName(c.full_name, o.order_number), download);
}
