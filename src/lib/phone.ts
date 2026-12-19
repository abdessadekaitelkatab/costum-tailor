/** Moroccan / international phone -> WhatsApp digits (2126XXXXXXXX), or null. */
export function waNumber(phone: string | null | undefined) {
  if (!phone) return null;
  let d = phone.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (/^0[5-7]\d{8}$/.test(d)) d = `212${d.slice(1)}`;
  return /^\d{9,15}$/.test(d) ? d : null;
}
