import Link from 'next/link';
import { lt, type Locale, type LText } from '@ct/shared';

export function StatusBadge({ code, statuses, locale }: { code: string; statuses: { code: string; name: LText }[]; locale: Locale }) {
  const tone = code === 'cancelled' ? '!text-danger !border-danger/40' : ['ready', 'shipped', 'delivered'].includes(code) ? '!text-ok !border-ok/40' : code === 'received' ? '!border-gold !text-gold-dark' : '';
  return <span className={`badge ${tone}`}>{lt(statuses.find((s) => s.code === code)?.name, locale) || code}</span>;
}
export function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card kpi p-5">
      <p className="label">{label}</p>
      <p className="font-serif text-3xl lg:text-[2.1rem] num !text-start mt-2">{value}</p>
      {hint && <p className="text-xs text-stone mt-1">{hint}</p>}
    </div>
  );
}
export function AdminHeader({ title, eyebrow, action }: { title: string; eyebrow?: string; action?: { href: string; label: string } }) {
  return (
    <div className="page-head flex flex-wrap items-end justify-between gap-4">
      <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1 className="h-display text-4xl md:text-5xl mt-1">{title}</h1></div>
      {action && <Link href={action.href} className="btn btn-primary btn-sm">{action.label}</Link>}
    </div>
  );
}
/** Plain horizontal bars: one value per row, labelled directly (no legend needed). */
export function Bars({ rows, format }: { rows: { label: string; value: number }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate text-stone">{r.label}</span>
          <span className="h-2 bg-ivory rounded-full overflow-hidden"><span className="block h-2 bg-gradient-to-r from-ink to-gold-dark" style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="num">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}
export const H = ({ locale }: { locale: Locale }) => <input type="hidden" name="locale" value={locale} />;
