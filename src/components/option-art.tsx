/** Small line drawings that show what each tailoring option looks like (our own drawings, shown on the option cards). */
import type { ReactNode } from 'react';

const B = ({ x, y, r = 2.2 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill="currentColor" stroke="none" />;
const Torso = ({ db = false, low = 30 }: { db?: boolean; low?: number }) => (
  <>
    <path d={`M12 14 L30 8 L${db ? 46 : 40} ${low} L50 8 L68 14 L70 74 L10 74 Z`} />
    <path d={db ? `M46 ${low} L46 74` : `M40 ${low} L40 74`} />
  </>
);
const Btns = ({ n, db = false, close = n, top = 42 }: { n: number; db?: boolean; close?: number; top?: number }) => {
  const rows = db ? n / 2 : n, step = rows > 2 ? 9 : 10;
  return <>{Array.from({ length: rows }, (_, i) => db
    ? <g key={i}><B x={42} y={top + i * step} r={i >= rows - close ? 2.2 : 1.6} /><B x={54} y={top + i * step} r={i >= rows - close ? 2.2 : 1.6} /></g>
    : <B key={i} x={43} y={top + i * step} />)}</>;
};
const Lapel = ({ kind, w = 8 }: { kind: string; w?: number }) => {
  const notchY = kind === 'low_notch' ? 46 : 34;
  if (kind === 'shawl') return <path d={`M40 10 Q${40 - w * 3} 40 40 70`} />;
  if (kind === 'mandarin') return <><path d="M28 18 Q40 24 52 18 L52 12 Q40 18 28 12 Z" /><path d="M40 21 L40 72" /></>;
  if (kind === 'peak') return <path d={`M40 10 L${40 - w * 2.4} ${notchY - 6} L${40 - w * 1.2} ${notchY - 2} L${40 - w * 2.2} ${notchY + 2} L40 70`} />;
  return <path d={`M40 10 L${40 - w * 2} ${notchY} L${40 - w * 1.2} ${notchY + 2} L${40 - w * 2.2} ${notchY + 6} L40 70`} />;
};
const Leg = ({ hem = false, lined = 0, wide = 0 }: { hem?: boolean; lined?: number; wide?: number }) => (
  <>
    {lined > 0 && <path d={`M26 8 L54 8 L${55 + wide / 2} ${8 + lined} L${25 - wide / 2} ${8 + lined} Z`} fill="currentColor" opacity=".15" stroke="none" />}
    <path d={`M26 8 L54 8 L${58 + wide} 72 L${22 - wide} 72 Z`} />
    {hem && <path d={`M${22.5 - wide} 64 L${57.5 + wide} 64`} strokeWidth={2.4} />}
  </>
);
const Waist = ({ children }: { children?: ReactNode }) => <><path d="M8 16 L72 16 L72 26 L8 26 Z" /><path d="M10 26 L14 74 M70 26 L66 74 M40 26 L40 50" />{children}</>;
const Vest = ({ n = 5, db = false, lapel }: { n?: number; db?: boolean; lapel?: string }) => (
  <>
    <path d={`M18 10 L32 10 L${db ? 46 : 40} 34 L48 10 L62 10 L66 64 L52 74 L${db ? 46 : 40} 68 L28 74 L14 64 Z`} />
    {lapel === 'notch' && <path d="M32 10 L26 22 L30 23 L28 28 L39 34" />}
    {lapel === 'shawl' && <path d="M32 10 Q22 26 39 34" />}
    {Array.from({ length: db ? n / 2 : n }, (_, i) => db
      ? <g key={i}><B x={42} y={38 + i * 8} r={1.8} /><B x={54} y={38 + i * 8} r={1.8} /></g>
      : <B key={i} x={41} y={36 + i * (30 / n)} r={1.8} />)}
  </>
);

type Draw = () => ReactNode;
const ART: Record<string, Record<string, Draw>> = {
  jacket_closure: {
    single_breasted: () => <><Torso /><Btns n={2} /></>,
    double_breasted: () => <><Torso db /><Btns n={4} db close={2} /></>,
  },
  jacket_buttons: {
    one: () => <><Torso low={40} /><Btns n={1} top={50} /></>,
    two: () => <><Torso /><Btns n={2} /></>,
    three_roll_two: () => <><Torso low={34} /><Btns n={3} top={38} /><path d="M40 34 Q38 38 40 42" /></>,
    three: () => <><Torso low={26} /><Btns n={3} top={34} /></>,
    four: () => <><Torso low={22} /><Btns n={4} top={28} /></>,
    db_four_one: () => <><Torso db low={40} /><Btns n={4} db close={1} top={46} /></>,
    db_four_two: () => <><Torso db /><Btns n={4} db close={2} top={42} /></>,
    db_six_one: () => <><Torso db low={34} /><Btns n={6} db close={1} top={36} /></>,
    db_six_two: () => <><Torso db /><Btns n={6} db close={2} top={34} /></>,
  },
  lapel: Object.fromEntries(['notch', 'peak', 'shawl', 'low_notch', 'mandarin'].map((k) => [k, () => <><path d="M40 10 L66 14 L70 74 L40 74" opacity=".35" /><Lapel kind={k} /></>])),
  lapel_width: Object.fromEntries([['narrow', 6], ['standard', 8], ['wide', 10.5]].map(([k, w]) => [k, () => <><path d="M40 10 L66 14 L70 74 L40 74" opacity=".35" /><Lapel kind="notch" w={w as number} /></>])),
  lapel_buttonhole: {
    standard: () => <><Lapel kind="notch" /><path d="M26 44 L33 46" strokeWidth={2.4} /></>,
    milanese: () => <><Lapel kind="notch" /><path d="M25 43 L34 46" strokeWidth={3.4} strokeLinecap="round" /></>,
    contrast: () => <><Lapel kind="notch" /><path d="M26 44 L33 46" strokeWidth={2.6} stroke="#B69A70" /></>,
    none: () => <Lapel kind="notch" />,
  },
  pockets: {
    straight: () => <><path d="M14 30 L66 30 L66 60 L14 60" opacity=".3" /><path d="M20 40 L60 40 L60 50 L20 50 Z" /></>,
    jetted: () => <><path d="M14 30 L66 30 L66 60 L14 60" opacity=".3" /><path d="M20 45 L60 45 M20 48 L60 48" /></>,
    slanted: () => <><path d="M14 30 L66 30 L66 60 L14 60" opacity=".3" /><path d="M20 44 L60 36 L60 46 L20 54 Z" /></>,
    patch: () => <><path d="M14 30 L66 30 L66 60 L14 60" opacity=".3" /><path d="M22 38 L58 38 L58 66 Q40 70 22 66 Z" /></>,
  },
  ticket_pocket: {
    none: () => <path d="M20 44 L60 44 L60 54 L20 54 Z" />,
    ticket: () => <><path d="M24 26 L56 26 L56 34 L24 34 Z" /><path d="M20 44 L60 44 L60 54 L20 54 Z" /></>,
  },
  chest_pocket: {
    welt: () => <><path d="M10 20 Q40 12 70 20" opacity=".3" /><path d="M22 42 L58 38 L58 44 L22 48 Z" /></>,
    boat: () => <><path d="M10 20 Q40 12 70 20" opacity=".3" /><path d="M22 44 Q40 34 58 38 L58 44 Q40 40 22 50 Z" /></>,
    patch: () => <><path d="M10 20 Q40 12 70 20" opacity=".3" /><path d="M24 36 L56 36 L56 60 Q40 63 24 60 Z" /></>,
    none: () => <path d="M10 20 Q40 12 70 20" opacity=".3" />,
  },
  vent: {
    none: () => <path d="M14 8 L66 8 L70 74 L10 74 Z" />,
    single: () => <><path d="M14 8 L66 8 L70 74 L10 74 Z" /><path d="M40 8 L40 74 M40 50 L44 74" /></>,
    double: () => <><path d="M14 8 L66 8 L70 74 L10 74 Z" /><path d="M24 50 L24 74 M56 50 L56 74" /></>,
  },
  sleeve_detail: Object.fromEntries([['four_kissing', 4, 4.2], ['four_working', 4, 6], ['three', 3, 6], ['two', 2, 6]].map(([k, n, gap]) => [k, () => (
    <><path d="M18 8 L50 8 L64 72 L32 72 Z" />{Array.from({ length: n as number }, (_, i) => <B key={i} x={52 - i * (gap as number) * 0.25} y={62 - i * (gap as number)} r={2.1} />)}
      {k === 'four_working' && Array.from({ length: 4 }, (_, i) => <path key={i} d={`M${48 - i * 1.5} ${62 - i * 6} l-5 0`} strokeWidth={1} />)}</>)])),
  button_style: {
    horn: () => <><circle cx={40} cy={40} r={22} fill="#5B4636" opacity=".85" /><circle cx={40} cy={40} r={22} /><B x={35} y={36} r={2.4} /><B x={45} y={36} r={2.4} /><B x={35} y={46} r={2.4} /><B x={45} y={46} r={2.4} /></>,
    corozo: () => <><circle cx={40} cy={40} r={22} fill="#D8CDB8" /><circle cx={40} cy={40} r={22} /><B x={35} y={36} r={2.4} /><B x={45} y={36} r={2.4} /><B x={35} y={46} r={2.4} /><B x={45} y={46} r={2.4} /></>,
    metal: () => <><circle cx={40} cy={40} r={22} fill="#B69A70" /><circle cx={40} cy={40} r={22} /><circle cx={40} cy={40} r={14} /><path d="M33 40 L47 40 M40 33 L40 47" /></>,
    covered: () => <><circle cx={40} cy={40} r={22} fill="currentColor" opacity=".25" /><circle cx={40} cy={40} r={22} /><path d="M24 30 L56 50 M24 40 L52 56 M28 26 L56 42" opacity=".5" /></>,
  },
  lining_type: {
    full: () => <><path d="M12 14 L30 8 L40 30 L50 8 L68 14 L70 74 L10 74 Z" /><path d="M16 18 L34 14 L40 30 L40 72 L14 72 Z" fill="currentColor" opacity=".2" /></>,
    half: () => <><path d="M12 14 L30 8 L40 30 L50 8 L68 14 L70 74 L10 74 Z" /><path d="M16 18 L34 14 L40 30 L40 46 L15 42 Z" fill="currentColor" opacity=".2" /></>,
    unlined: () => <><path d="M12 14 L30 8 L40 30 L50 8 L68 14 L70 74 L10 74 Z" /><path d="M22 20 L22 70 M30 26 L30 70" strokeDasharray="2 3" opacity=".6" /></>,
  },
  lining: Object.fromEntries([['matching', ''], ['contrast_gold', '#B69A70'], ['paisley', '#6B2737'], ['black', '#111111'], ['navy', '#1C2A44']].map(([k, c]) => [k, () => (
    <><path d="M12 14 L30 8 L40 30 L50 8 L68 14 L70 74 L10 74 Z" /><path d="M16 18 L34 14 L40 30 L40 72 L14 72 Z" fill={c || 'currentColor'} opacity={c ? 1 : 0.25} />
      {k === 'paisley' && <path d="M22 34 q4 -6 8 0 q-4 6 -8 0 M24 52 q4 -6 8 0 q-4 6 -8 0" stroke="#B69A70" />}</>)])),
  pick_stitch: {
    none: () => <Lapel kind="notch" />,
    hand: () => <><Lapel kind="notch" /><path d="M37 14 L20 36 L22 42 L37 66" strokeDasharray="1 3" /></>,
  },
  shoulder: {
    natural: () => <><path d="M6 40 Q20 30 34 22 Q40 20 46 22 Q62 30 74 40" /><path d="M14 36 L14 74 M66 36 L66 74" /></>,
    structured: () => <><path d="M6 32 L34 22 Q40 20 46 22 L74 32" /><path d="M8 32 L10 74 M72 32 L70 74" /></>,
    roped: () => <><path d="M6 32 L30 22 Q36 16 40 22 Q44 16 50 22 L74 32" /><path d="M8 32 L10 74 M72 32 L70 74" /></>,
  },
  jacket_fit: Object.fromEntries([['slim', 6], ['regular', 2], ['comfort', -3]].map(([k, c]) => [k, () => <><path d={`M12 12 L30 8 L40 30 L50 8 L68 12 L${68 - (c as number)} 44 L70 74 L10 74 L${12 + (c as number)} 44 Z`} /><path d="M40 30 L40 74" /></>])),
  trouser_fit: Object.fromEntries([['slim', -6], ['regular', 0], ['relaxed', 4], ['wide', 9]].map(([k, w]) => [k, () => <Leg wide={w as number} />])),
  trouser_front: {
    flat: () => <Waist />,
    single_pleat: () => <Waist><path d="M28 26 L29 46 M52 26 L51 46" /></Waist>,
    double_pleat: () => <Waist><path d="M28 26 L29 46 M33 26 L33.5 42 M52 26 L51 46 M47 26 L46.5 42" /></Waist>,
  },
  trouser_front_pocket: {
    slanted: () => <Waist><path d="M16 26 L24 46 M64 26 L56 46" /></Waist>,
    american: () => <Waist><path d="M16 26 Q24 30 26 40 M64 26 Q56 30 54 40" /></Waist>,
    straight: () => <Waist><path d="M11 30 L12.5 50 M69 30 L67.5 50" strokeWidth={2.4} /></Waist>,
  },
  trouser_back_pocket: {
    none: () => <Waist />,
    one: () => <Waist><path d="M46 36 L64 36" strokeWidth={2.4} /><B x={55} y={33} r={1.8} /></Waist>,
    two: () => <Waist><path d="M16 36 L34 36 M46 36 L64 36" strokeWidth={2.4} /><B x={25} y={33} r={1.8} /><B x={55} y={33} r={1.8} /></Waist>,
    two_flap: () => <Waist><path d="M16 34 L34 34 L33 41 L17 41 Z M46 34 L64 34 L63 41 L47 41 Z" /><B x={25} y={39} r={1.6} /><B x={55} y={39} r={1.6} /></Waist>,
  },
  trouser_hem: { plain: () => <Leg />, cuffed: () => <Leg hem /> },
  trouser_lining: { none: () => <Leg />, knee: () => <Leg lined={34} />, full: () => <Leg lined={64} /> },
  trouser_waistband: {
    belt_loops: () => <Waist><path d="M20 14 L20 28 M40 14 L40 28 M60 14 L60 28" strokeWidth={3} /></Waist>,
    side_adjusters: () => <Waist><path d="M8 19 L16 19 L16 23 L8 23" /><path d="M72 19 L64 19 L64 23 L72 23" /></Waist>,
    extended_tab: () => <Waist><path d="M40 16 L54 16 L56 21 L54 26 L40 26" /><B x={51} y={21} r={1.6} /></Waist>,
    braces: () => <Waist><B x={24} y={20} r={1.8} /><B x={30} y={20} r={1.8} /><B x={50} y={20} r={1.8} /><B x={56} y={20} r={1.8} /></Waist>,
  },
  trouser_closure: {
    zip: () => <><path d="M24 8 L56 8 L58 72 L22 72 Z" /><path d="M40 12 Q46 30 40 46" /><path d="M41 14 L43 14 M42 20 L44 20 M42 26 L44 26 M42 32 L44 32 M41 38 L43 38" strokeWidth={1} /></>,
    buttons: () => <><path d="M24 8 L56 8 L58 72 L22 72 Z" /><path d="M40 12 Q46 30 40 46" /><B x={42} y={18} r={1.8} /><B x={43} y={27} r={1.8} /><B x={42} y={36} r={1.8} /></>,
  },
  waistcoat_style: {
    single_4: () => <Vest n={4} />, single_5: () => <Vest n={5} />, single_6: () => <Vest n={6} />,
    double_6: () => <Vest n={6} db />, double_8: () => <Vest n={8} db />,
  },
  waistcoat_lapel: { none: () => <Vest />, notch: () => <Vest lapel="notch" />, shawl: () => <Vest lapel="shawl" /> },
  waistcoat_pockets: {
    two: () => <><Vest /><path d="M20 54 L32 52 M48 52 L60 54" strokeWidth={2.4} /></>,
    three: () => <><Vest /><path d="M20 54 L32 52 M48 52 L60 54 M48 26 L58 25" strokeWidth={2.4} /></>,
    four: () => <><Vest /><path d="M20 54 L32 52 M48 52 L60 54 M48 26 L58 25 M22 25 L32 26" strokeWidth={2.4} /></>,
  },
  waistcoat_back: {
    lining: () => <path d="M18 10 L62 10 L66 70 L14 70 Z" fill="currentColor" fillOpacity=".15" />,
    lining_strap: () => <><path d="M18 10 L62 10 L66 70 L14 70 Z" fill="currentColor" fillOpacity=".15" /><path d="M16 46 L64 46 M16 50 L64 50" /><path d="M36 44 L44 44 L44 52 L36 52 Z" /></>,
    fabric: () => <path d="M18 10 L62 10 L66 70 L14 70 Z" fill="currentColor" fillOpacity=".45" />,
  },
};

export function hasOptionArt(option: string) { return option in ART; }

export function OptionArt({ option, value, color, className }: { option: string; value: string; color?: string | null; className?: string }) {
  const draw = ART[option]?.[value];
  if (!draw) return null;
  return (
    <svg viewBox="0 0 80 80" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round"
      style={option === 'lining' && value === 'matching' && color ? { color } : undefined}>
      {draw()}
    </svg>
  );
}
