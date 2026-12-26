/** Letters and digits of a name joined by "-", accents dropped (Arabic letters kept): "Mohammed Amine Benjelloun". */
function slugName(s: string | null | undefined, max = 60): string {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
}

/** Receipt file name with the client's name and the order number (person, 2026-12-16): "Recu-Mohammed-Benjelloun-CT26-001014.pdf". */
export function receiptFileName(clientName: string | null | undefined, orderNumber: string): string {
  const n = slugName(clientName);
  return `Recu-${n ? `${n}-` : ''}${orderNumber}.pdf`;
}
