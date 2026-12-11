import Link from 'next/link';
import { lt, type Locale, type LText } from '@ct/shared';
import { Icon } from './lux-icons';

export function StatusBadge({ code, statuses, locale }: { code: string; statuses: { code: string; name: LText }[]; locale: Locale }) {
  const tone = code === 'cancelled' ? '!text-danger !border-danger/40' : ['ready', 'shipped', 'delivered'].includes(code) ? '!text-ok !border-ok/40' : code === 'received' ? '!border-gold !text-gold-dark' : '';
  return <span className={`badge ${tone}`}>{lt(statuses.find((s) => s.code === code)?.name, locale) || code}</span>;
}
export function Kpi({ label, value, hint, icon, delta, spark, ring }: { label: string; value: string; hint?: string; icon?: string; delta?: { text: string; dir: 'up' | 'down' | 'flat'; good?: boolean }; spark?: number[]; ring?: number }) {
  const tone = !delta || delta.dir === 'flat' ? 'text-stone' : (delta.good ?? delta.dir === 'up') ? 'text-ok' : 'text-danger';
  return (
    <div className="card kpi p-4 sm:p-5 flex items-start gap-3 sm:gap-4 min-w-0">
      {icon && <span className="kpi-icon hidden sm:inline-flex"><Icon name={icon} size={20} /></span>}
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] sm:text-[13px] text-ink-2/80 leading-snug line-clamp-2">{label}</p>
        <p className="kpi-value text-[1.5rem] sm:text-[1.9rem] leading-none mt-2 whitespace-nowrap">{value}</p>
        {delta && <p className={`text-[11px] mt-2 leading-snug ${tone}`}><Icon name={delta.dir === 'down' ? 'down' : delta.dir === 'up' ? 'up' : 'arrow'} size={12} strokeWidth={2} className="inline -mt-0.5 me-1" />{delta.text}</p>}
        {hint && <p className="text-[11.5px] text-stone mt-1 truncate">{hint}</p>}
      </div>
      {spark && spark.length > 1 && <Spark values={spark} />}
      {ring != null && <Ring value={ring} />}
    </div>
  );
}
function Spark({ values }: { values: number[] }) {
  const w = 92, h = 44, max = Math.max(1, ...values), min = Math.min(0, ...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 4 - ((v - min) / (max - min || 1)) * (h - 8)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="hidden 2xl:block shrink-0 self-end opacity-90" aria-hidden>
      <defs><linearGradient id="spk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#B69A6A" stopOpacity=".35" /><stop offset="1" stopColor="#B69A6A" stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L${w},${h} L0,${h} Z`} fill="url(#spk)" /><path d={d} fill="none" stroke="#9C7F52" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
function Ring({ value }: { value: number }) {
  const r = 17, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  return (
    <svg width="46" height="46" viewBox="0 0 46 46" className="hidden md:block shrink-0 self-center -rotate-90" aria-hidden>
      <circle cx="23" cy="23" r={r} fill="none" stroke="#EFE8DC" strokeWidth="4" />
      <circle cx="23" cy="23" r={r} fill="none" stroke="#B69A6A" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} />
    </svg>
  );
}
/** Page header. With `image` it becomes an editorial banner (photo + dark veil); otherwise a refined title row. */
export function AdminHeader({ title, eyebrow, action, image, lead, children }: { title: string; eyebrow?: string; action?: { href: string; label: string }; image?: string; lead?: string; children?: React.ReactNode }) {
  const act = action && <Link href={action.href} className={`btn btn-sm ${image ? 'btn-gold' : 'btn-primary'}`}><Icon name="plus" size={15} strokeWidth={1.8} />{action.label.replace(/^\+\s*/, '')}</Link>;
  if (image) return (
    <header className="page-hero mb-8 min-h-[190px] sm:min-h-[220px] flex items-end">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" className="object-[70%_30%]" />
      <div className="relative w-full flex flex-wrap items-end justify-between gap-5 p-6 sm:p-9">
        <div className="max-w-xl">{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1 className="h-display text-ivory mt-2">{title}</h1>{lead && <p className="text-ivory/75 text-sm mt-3">{lead}</p>}</div>
        {(act || children) && <div className="flex flex-wrap gap-2">{children}{act}</div>}
      </div>
    </header>
  );
  return (
    <div className="page-head flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1 className="h-display mt-1.5">{title}</h1>{lead && <p className="text-stone text-sm mt-2">{lead}</p>}</div>
      {(act || children) && <div className="flex flex-wrap gap-2">{children}{act}</div>}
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
          <span className="h-1.5 bg-[#EFE8DC] rounded-full overflow-hidden"><span className="block h-1.5 rounded-full bg-gradient-to-r from-ink to-[#3a342c]" style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="num">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}
export const H = ({ locale }: { locale: Locale }) => <input type="hidden" name="locale" value={locale} />;

/** Smooth area chart (server-rendered SVG). Hover a month to read its value. */
export function AreaChart({ points }: { points: { label: string; value: number; display: string; full: string }[] }) {
  const W = 720, H = 240, L = 8, R = 8, T = 24, B = 30;
  const max = Math.max(1, ...points.map((p) => p.value));
  const step = points.length > 1 ? (W - L - R) / (points.length - 1) : 0;
  const xy = points.map((p, i) => [L + i * step, T + (1 - p.value / max) * (H - T - B)] as const);
  const path = xy.reduce((d, [x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = xy[i - 1]!; const cx = (px + x) / 2;
    return `${d} C${cx},${py} ${cx},${y} ${x},${y}`;
  }, '');
  const grid = [0, .25, .5, .75, 1].map((g) => T + g * (H - T - B));
  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible" role="img" aria-label={points.map((p) => `${p.full}: ${p.display}`).join(', ')}>
        <defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#B69A6A" stopOpacity=".32" /><stop offset="1" stopColor="#B69A6A" stopOpacity="0" /></linearGradient></defs>
        {grid.map((y) => <line key={y} x1={L} x2={W - R} y1={y} y2={y} stroke="#EDE6DA" strokeDasharray="3 5" />)}
        {xy.length > 1 && <path d={`${path} L${xy[xy.length - 1]![0]},${H - B} L${xy[0]![0]},${H - B} Z`} fill="url(#area)" />}
        <path d={path} fill="none" stroke="#9C7F52" strokeWidth="2" />
        {xy.map(([x, y], i) => (
          <g key={i} className="group/pt">
            <rect x={x - step / 2} y={T - 20} width={Math.max(step, 24)} height={H - T} fill="transparent" />
            <line x1={x} x2={x} y1={y} y2={H - B} stroke="#B69A6A" strokeOpacity="0" className="group-hover/pt:[stroke-opacity:.5]" strokeDasharray="2 3" />
            <circle cx={x} cy={y} r="3.6" fill="#FFFEFC" stroke="#9C7F52" strokeWidth="1.8" className="transition-all group-hover/pt:[r:5.5]" />
            <g className="opacity-0 group-hover/pt:opacity-100 transition-opacity pointer-events-none">
              <rect x={Math.min(Math.max(x - 62, 0), W - 124)} y={Math.max(y - 52, 0)} width="124" height="40" rx="7" fill="#111" />
              <text x={Math.min(Math.max(x, 62), W - 62)} y={Math.max(y - 52, 0) + 16} textAnchor="middle" fill="#D9C7A4" fontSize="10.5">{points[i]!.full}</text>
              <text x={Math.min(Math.max(x, 62), W - 62)} y={Math.max(y - 52, 0) + 31} textAnchor="middle" fill="#F7F4EE" fontSize="12.5" fontWeight="600">{points[i]!.display}</text>
            </g>
            <text x={x} y={H - 8} textAnchor="middle" fill="#857F75" fontSize="11">{points[i]!.label}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
