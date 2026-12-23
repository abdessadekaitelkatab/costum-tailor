import 'server-only';
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';

/** Standard PDF fonts only cover Latin (WinAnsi). Arabic text is not drawable with them, so sheets are produced in FR/EN. */
export const safe = (s: unknown) => String(s ?? '').normalize('NFC').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF€]/g, '?');

export async function newDoc(title: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(safe(title)); doc.setCreator('COSTUM TAILOR'); doc.setProducer('COSTUM TAILOR');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  return new Writer(doc, font, bold, serif);
}

const INK = rgb(0.067, 0.067, 0.067), STONE = rgb(0.54, 0.52, 0.49), GOLD = rgb(0.71, 0.6, 0.44);

export class Writer {
  page!: PDFPage; y = 0; readonly m = 48; readonly w = 595.28; readonly h = 841.89;
  constructor(readonly doc: PDFDocument, readonly font: PDFFont, readonly bold: PDFFont, readonly serif: PDFFont) { this.addPage(); }
  addPage() { this.page = this.doc.addPage([this.w, this.h]); this.y = this.h - this.m; }
  ensure(space: number) { if (this.y - space < this.m) this.addPage(); }
  header(brandLine: string, right: string) {
    this.page.drawText('COSTUM TAILOR', { x: this.m, y: this.y - 18, size: 20, font: this.serif, color: INK });
    this.page.drawText(safe(brandLine), { x: this.m, y: this.y - 32, size: 8, font: this.font, color: GOLD });
    const rw = this.bold.widthOfTextAtSize(safe(right), 12);
    this.page.drawText(safe(right), { x: this.w - this.m - rw, y: this.y - 18, size: 12, font: this.bold, color: INK });
    this.y -= 44; this.rule();
  }
  rule() { this.page.drawLine({ start: { x: this.m, y: this.y }, end: { x: this.w - this.m, y: this.y }, thickness: 0.5, color: STONE }); this.y -= 12; }
  title(s: string) { this.ensure(30); this.y -= 6; this.page.drawText(safe(s).toUpperCase(), { x: this.m, y: this.y, size: 9, font: this.bold, color: GOLD }); this.y -= 14; }
  text(s: string, opts: { size?: number; bold?: boolean; color?: 'ink' | 'stone'; x?: number; maxWidth?: number } = {}) {
    const size = opts.size ?? 10, f = opts.bold ? this.bold : this.font, x = opts.x ?? this.m, maxW = opts.maxWidth ?? this.w - this.m - x;
    for (const line of this.wrap(safe(s), f, size, maxW)) { this.ensure(size + 4); this.page.drawText(line, { x, y: this.y, size, font: f, color: opts.color === 'stone' ? STONE : INK }); this.y -= size + 4; }
  }
  /** Captioned photos in one row, all the same height, shrunk together if they are wider than the page. */
  photos(shots: { img: PDFImage; label: string }[], height: number, gap = 10) {
    if (!shots.length) return;
    const room = this.w - 2 * this.m - gap * (shots.length - 1);
    const h = Math.min(height, room / shots.reduce((a, s) => a + s.img.width / s.img.height, 0));
    this.ensure(h + 20);
    let x = this.m;
    for (const { img, label } of shots) {
      const pw = h * img.width / img.height;
      this.page.drawImage(img, { x, y: this.y - h, width: pw, height: h });
      this.page.drawText(safe(label), { x: x + (pw - this.font.widthOfTextAtSize(safe(label), 7)) / 2, y: this.y - h - 10, size: 7, font: this.font, color: STONE });
      x += pw + gap;
    }
    this.y -= h + 26;
  }
  /** Two-column key/value rows, flowing in `cols` columns. Long values wrap (nothing is cut off). */
  pairs(rows: [string, string][], cols = 2) {
    const colW = (this.w - 2 * this.m) / cols, lh = 12;
    for (let i = 0; i < rows.length; i += cols) {
      const cells = rows.slice(i, i + cols).map(([k, v]) => {
        const key = safe(k), kw = Math.min(this.font.widthOfTextAtSize(key, 9), colW * 0.5);
        const keyLines = this.wrap(key, this.font, 9, colW * 0.5);
        const valLines = this.wrap(safe(v), this.bold, 9, colW - 20 - kw - 8);
        return { keyLines, valLines };
      });
      const n = Math.max(...cells.map((c) => Math.max(c.keyLines.length, c.valLines.length)));
      this.ensure(n * lh + 4);
      cells.forEach(({ keyLines, valLines }, j) => {
        const x = this.m + j * colW;
        keyLines.forEach((l, r) => this.page.drawText(l, { x, y: this.y - r * lh, size: 9, font: this.font, color: STONE }));
        valLines.forEach((l, r) => { const vw = this.bold.widthOfTextAtSize(l, 9); this.page.drawText(l, { x: x + colW - 16 - vw, y: this.y - r * lh, size: 9, font: this.bold, color: INK }); });
      });
      this.y -= (n - 1) * lh + 4;
      this.page.drawLine({ start: { x: this.m, y: this.y }, end: { x: this.w - this.m, y: this.y }, thickness: 0.25, color: rgb(0.89, 0.87, 0.83) }); this.y -= 11;
    }
  }
  /** Table with fixed column ratios; the last column is right-aligned. */
  table(head: string[], rows: string[][], ratios: number[]) {
    const total = this.w - 2 * this.m, xs: number[] = []; let acc = this.m;
    for (const r of ratios) { xs.push(acc); acc += r * total; }
    const draw = (cells: string[], f: PDFFont, color = INK) => {
      this.ensure(16);
      cells.forEach((c, i) => {
        const cw = ratios[i] * total - 6, txt = this.fit(safe(c), f, 9, cw);
        const x = i === cells.length - 1 ? xs[i] + ratios[i] * total - f.widthOfTextAtSize(txt, 9) : xs[i];
        this.page.drawText(txt, { x, y: this.y, size: 9, font: f, color });
      });
      this.y -= 14;
    };
    draw(head, this.bold, STONE); for (const r of rows) draw(r, this.font);
    this.y -= 4;
  }
  /** A row of framed cells: small label on top, value below (bold, larger for emphasis). */
  boxes(cells: [string, string][], opts: { size?: number; height?: number; dark?: number } = {}) {
    const size = opts.size ?? 11, hgt = opts.height ?? 40, gap = 8;
    this.ensure(hgt + 6);
    const cw = (this.w - 2 * this.m - gap * (cells.length - 1)) / cells.length;
    cells.forEach(([k, v], i) => {
      const x = this.m + i * (cw + gap), y = this.y - hgt, dark = opts.dark === i;
      this.page.drawRectangle({ x, y, width: cw, height: hgt, borderColor: dark ? INK : rgb(0.8, 0.77, 0.72), borderWidth: dark ? 1 : 0.6, color: dark ? INK : undefined });
      this.page.drawText(this.fit(safe(k).toUpperCase(), this.font, 7, cw - 16), { x: x + 8, y: y + hgt - 13, size: 7, font: this.font, color: dark ? GOLD : STONE });
      this.page.drawText(this.fit(safe(v), this.bold, size, cw - 16), { x: x + 8, y: y + 9, size, font: this.bold, color: dark ? rgb(0.96, 0.95, 0.93) : INK });
    });
    this.y -= hgt + 12;
  }
  /** Bold label on the left, wrapped text on the right (one receipt detail line). */
  line(label: string, value: string, labelW = 90) {
    const lines = this.wrap(safe(value), this.font, 9.5, this.w - 2 * this.m - labelW);
    this.ensure(lines.length * 13 + 4);
    this.page.drawText(safe(label), { x: this.m, y: this.y, size: 9.5, font: this.bold, color: INK });
    for (const l of lines) { this.page.drawText(l, { x: this.m + labelW, y: this.y, size: 9.5, font: this.font, color: INK }); this.y -= 13; }
    this.y -= 3;
  }
  private fit(s: string, f: PDFFont, size: number, w: number) { if (f.widthOfTextAtSize(s, size) <= w) return s; while (s.length > 1 && f.widthOfTextAtSize(`${s}…`, size) > w) s = s.slice(0, -1); return `${s}…`; }
  private wrap(s: string, f: PDFFont, size: number, w: number) {
    const out: string[] = [];
    for (const para of s.split('\n')) { let line = ''; for (const word of para.split(' ')) { const tryL = line ? `${line} ${word}` : word; if (f.widthOfTextAtSize(tryL, size) > w && line) { out.push(line); line = word; } else line = tryL; } out.push(line); }
    return out;
  }
  footer(s: string) { const pages = this.doc.getPages(); pages.forEach((p, i) => p.drawText(`${safe(s)} · ${i + 1}/${pages.length}`, { x: this.m, y: 24, size: 7, font: this.font, color: STONE })); }
  async bytes() { return this.doc.save(); }
}
/** File name for the Content-Disposition header: an ASCII copy for old clients plus the real name (accents, Arabic) in filename*. */
export const contentDisposition = (name: string, download = false) => {
  const ascii = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]/g, '_');
  return `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
};
export const pdfResponse = (bytes: Uint8Array, name: string, download = false) => new Response(new Blob([bytes as BlobPart], { type: 'application/pdf' }), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': contentDisposition(name, download), 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } });
