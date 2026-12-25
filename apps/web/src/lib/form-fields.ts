/** Reads and writes what is typed in a plain HTML form, so it can be put back. Hidden fields, files and passwords are left out. */
export type FieldMap = Record<string, string | boolean>;
type El = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function fields(form: HTMLFormElement): [string, El][] {
  const seen = new Map<string, number>();
  const out: [string, El][] = [];
  for (const el of Array.from(form.elements) as El[]) {
    if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || !el.name || ['hidden', 'file', 'password', 'submit', 'button', 'reset'].includes(el.type)) continue;
    if (el.type === 'radio') { out.push([el.name, el]); continue; }
    const base = el.type === 'checkbox' ? `${el.name}=${el.value}` : el.name;
    const n = seen.get(base) ?? 0; seen.set(base, n + 1);
    out.push([n ? `${base}#${n}` : base, el]);
  }
  return out;
}

export function readFields(form: HTMLFormElement): FieldMap {
  const m: FieldMap = {};
  for (const [k, el] of fields(form)) {
    if (el.type === 'radio') { if ((el as HTMLInputElement).checked) m[k] = el.value; }
    else m[k] = el.type === 'checkbox' ? (el as HTMLInputElement).checked : el.value;
  }
  return m;
}

/** What differs from the way the form opened, or null. */
export function changedFields(now: FieldMap, initial: FieldMap): FieldMap | null {
  const d = Object.entries(now).filter(([k, v]) => v !== (initial[k] ?? ''));
  return d.length ? Object.fromEntries(d) : null;
}

/** Puts values back as if typed (React and the page's own listeners see every change). */
export function writeFields(form: HTMLFormElement, m: FieldMap) {
  for (const [k, el] of fields(form)) {
    const v = m[k];
    if (v === undefined) continue;
    if (el.type === 'radio') { if (el.value === v && !(el as HTMLInputElement).checked) el.click(); continue; }
    if (el.type === 'checkbox') { if ((el as HTMLInputElement).checked !== v) el.click(); continue; }
    if (el.value === v) continue;
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
