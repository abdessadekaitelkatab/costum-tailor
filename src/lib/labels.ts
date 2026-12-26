import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { safe } from './pdf';

export interface LabelPiece { order: string; client: string; piece: string; atelier: string; due: string; group?: string | null; url: string; index: number; count: number }

const MM = 72 / 25.4;

/** One 70 × 40 mm label per piece: order number, client, piece, workshop, due date, and a QR code that opens the order. */
export async function labelsPdf(pieces: LabelPiece[], title: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(safe(title)); doc.setCreator('COSTUM TAILOR');
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), serif = await doc.embedFont(StandardFonts.TimesRoman);
  const W = 70 * MM, H = 40 * MM, pad = 3 * MM;
  const INK = rgb(0.067, 0.067, 0.067), GOLD = rgb(0.71, 0.6, 0.44), STONE = rgb(0.45, 0.43, 0.4);
  const fit = (s: string, f: typeof font, size: number, maxW: number) => {
    let x = safe(s);
    while (x.length > 1 && f.widthOfTextAtSize(x, size) > maxW) x = x.slice(0, -2) + '.';
    return x;
  };
  for (const p of pieces) {
    const page = doc.addPage([W, H]);
    const qr = QRCode.create(p.url, { errorCorrectionLevel: 'M' });
    const n = qr.modules.size, side = H - 2 * pad, cell = side / n, qx = W - pad - side, qy = pad;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) page.drawRectangle({ x: qx + c * cell, y: qy + (n - 1 - r) * cell, width: cell + 0.05, height: cell + 0.05, color: INK });
    }
    const tw = qx - pad - 2 * MM;
    let y = H - pad - 7;
    page.drawText('COSTUM', { x: pad, y, size: 7, font: serif, color: INK });
    page.drawText('TAILOR', { x: pad + serif.widthOfTextAtSize('COSTUM ', 7), y, size: 7, font: serif, color: GOLD });
    y -= 13;
    page.drawText(fit(p.order, bold, 11, tw), { x: pad, y, size: 11, font: bold, color: INK });
    y -= 10;
    page.drawText(fit(p.client, font, 7.5, tw), { x: pad, y, size: 7.5, font, color: INK });
    y -= 11;
    page.drawText(fit(`${p.piece}${p.count > 1 ? `  ${p.index}/${p.count}` : ''}`, bold, 8.5, tw), { x: pad, y, size: 8.5, font: bold, color: GOLD });
    y -= 9;
    page.drawText(fit([p.atelier, p.due].filter(Boolean).join(' · '), font, 6.5, tw), { x: pad, y, size: 6.5, font, color: STONE });
    if (p.group) { y -= 8; page.drawText(fit(p.group, font, 6.5, tw), { x: pad, y, size: 6.5, font, color: STONE }); }
  }
  return doc.save();
}
