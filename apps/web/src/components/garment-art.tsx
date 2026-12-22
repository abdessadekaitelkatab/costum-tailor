import type { Gender, Part } from '@ct/shared';

/** Editorial line illustration of a garment, drawn in the chosen cloth colour.
 *  Used as product imagery until real photography is uploaded, and as the live configurator preview. */
export interface GarmentStyle { lapel?: string; closure?: string; buttons?: string; pockets?: string; trouser_fit?: string; trouser_hem?: string; collar?: string; lining?: string }
/** Straight or double-breasted is told by the model, not asked in the configurator. */
export const modelClosure = (slug: string) => (/double-breasted|tuxedo-db/.test(slug) ? 'double_breasted' : 'single_breasted');
interface Props { parts: Part[]; gender: Gender; color?: string | null; texture?: string | null; check?: boolean; style?: GarmentStyle; className?: string; title?: string; background?: boolean }

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * (1 + amt))));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}
const M = 'translate(240,0) scale(-1,1)'; // mirror left half to the right

export function GarmentArt({ parts, gender, color, texture, check, style = {}, className, title, background = true }: Props) {
  const base = color && /^#[0-9a-f]{6}$/i.test(color) ? color : '#1C2A44';
  const dark = shade(base, -0.35);
  const light = shade(base, 0.25);
  const tex = texture ? [...texture].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36) : check ? 'c' : '';
  const id = `g${base.slice(1)}${parts.join('')}${tex}`;
  const fb = tex ? `url(#${id}t)` : base; // cloth fill: the fabric photo (or a check), else the plain colour
  const hasJ = parts.includes('jacket'), hasT = parts.includes('trousers'), hasW = parts.includes('waistcoat'), hasS = parts.includes('shirt');
  const cinch = gender === 'women' ? 8 : 0;
  const db = style.closure === 'double_breasted';
  const nBtn = style.buttons === 'one' ? 1 : style.buttons === 'three' ? 3 : style.buttons === 'four' ? 4 : 2;
  const lapel = style.lapel ?? 'notch';
  const lining = style.lining === 'contrast_gold' ? '#B69A70' : style.lining === 'paisley' ? '#6B2737' : dark;
  const legW = style.trouser_fit === 'wide' ? 10 : style.trouser_fit === 'slim' ? -5 : style.trouser_fit === 'relaxed' ? 5 : 0;

  const lapelPath = lapel === 'peak' ? 'M101 30 L78 42 L95 56 L88 62 L114 124 L120 72 Z'
    : lapel === 'shawl' ? 'M101 30 Q74 74 114 124 L120 72 Z'
    : 'M101 30 L88 51 L97 56 L86 61 L114 124 L120 72 Z';
  const breakX = db ? 108 : 114;

  return (
    <svg viewBox="0 0 240 330" role="img" aria-label={title} className={className} preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id={`${id}l`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".16" /><stop offset=".55" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".22" />
        </linearGradient>
        <pattern id={`${id}p`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#fff" strokeOpacity=".05" strokeWidth="2" />
        </pattern>
        {texture ? <pattern id={`${id}t`} width="48" height="48" patternUnits="userSpaceOnUse"><rect width="48" height="48" fill={fb} /><image href={texture} width="48" height="48" preserveAspectRatio="xMidYMid slice" /></pattern>
          : check ? <pattern id={`${id}t`} width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill={fb} /><path d="M0 0.5H14M0.5 0V14M0 7H14M7 0V14" stroke="#fff" strokeOpacity=".22" strokeWidth=".6" /><path d="M0 3.5H14M3.5 0V14" stroke={dark} strokeOpacity=".35" strokeWidth=".5" /></pattern> : null}
      </defs>
      {background && <rect width="240" height="330" fill="#EFEBE3" />}
      {background && <ellipse cx="120" cy="322" rx="74" ry="5" fill="#000" opacity=".08" />}
      <g stroke={dark} strokeWidth="1" strokeLinejoin="round">
        {hasT && (
          <g>
            <path d={`M${78 - legW / 2} ${hasJ || hasW ? 186 : 40} L${162 + legW / 2} ${hasJ || hasW ? 186 : 40} L${170 + legW} 316 L${128} 316 L120 ${hasJ || hasW ? 228 : 110} L112 316 L${70 - legW} 316 Z`} fill={fb} />
            <path d={`M${78 - legW / 2} ${hasJ || hasW ? 186 : 40} L${162 + legW / 2} ${hasJ || hasW ? 186 : 40} L${170 + legW} 316 L${128} 316 L120 ${hasJ || hasW ? 228 : 110} L112 316 L${70 - legW} 316 Z`} fill={`url(#${id}l)`} stroke="none" />
            {!hasJ && !hasW && <path d="M78 40 L162 40 L162 52 L78 52 Z" fill={dark} opacity=".5" />}
            <path d={`M96 ${hasJ || hasW ? 200 : 60} L92 312 M144 ${hasJ || hasW ? 200 : 60} L148 312`} stroke={light} strokeOpacity=".35" fill="none" />
            {style.trouser_hem === 'cuffed' && <path d={`M${70 - legW} 306 L112 306 M128 306 L${170 + legW} 306`} stroke={dark} strokeWidth="2" />}
          </g>
        )}
        {(hasS || hasJ || hasW) && (hasJ || hasW) && <path d="M100 30 L120 72 L140 30 Z" fill="#F7F5F0" />}
        {hasS && !hasJ && !hasW && (
          <g>
            <path d="M48 58 L30 72 L22 186 L40 190 L54 108 Z" fill={fb} /><path d={`${'M48 58 L30 72 L22 186 L40 190 L54 108 Z'}`} transform={M} fill={fb} />
            <path d={`M78 34 L120 50 L162 34 L192 58 L188 206 L52 206 L48 58 Z`} fill={fb} />
            <path d={`M78 34 L120 50 L162 34 L192 58 L188 206 L52 206 L48 58 Z`} fill={`url(#${id}l)`} stroke="none" />
            {style.collar === 'mandarin' ? <path d="M96 30 Q120 40 144 30 L144 40 Q120 50 96 40 Z" fill={fb} />
              : <><path d="M98 28 L120 50 L104 62 L88 38 Z" fill={fb} /><path d="M98 28 L120 50 L104 62 L88 38 Z" transform={M} fill={fb} /></>}
            <line x1="120" y1="50" x2="120" y2="206" stroke={dark} />
            {[72, 100, 128, 156, 184].map((y) => <circle key={y} cx="124" cy={y} r="2" fill="#F7F5F0" stroke={dark} strokeWidth=".5" />)}
          </g>
        )}
        {hasW && !hasJ && (
          <g>
            <path d={`M84 34 L120 116 L156 34 L176 58 L${172 - cinch / 2} 192 L120 210 L${68 + cinch / 2} 192 L64 58 Z`} fill={fb} />
            <path d={`M84 34 L120 116 L156 34 L176 58 L${172 - cinch / 2} 192 L120 210 L${68 + cinch / 2} 192 L64 58 Z`} fill={`url(#${id}l)`} stroke="none" />
            <path d="M84 34 L64 58 L64 70 L84 46 Z" fill={dark} opacity=".6" /><path d="M84 34 L64 58 L64 70 L84 46 Z" transform={M} fill={dark} opacity=".6" />
            {[126, 144, 162, 180].map((y) => <circle key={y} cx="120" cy={y} r="2.4" fill={dark} />)}
            <path d="M80 150 L100 150 M140 150 L160 150" stroke={light} />
          </g>
        )}
        {hasJ && (
          <g>
            <path d="M50 60 L30 72 L18 192 L38 196 L54 112 Z" fill={fb} />
            <path d="M50 60 L30 72 L18 192 L38 196 L54 112 Z" transform={M} fill={fb} />
            <path d={`M70 40 L101 30 L120 72 L139 30 L170 40 L190 60 L${190 - cinch} 130 L196 182 L170 202 L120 208 L70 202 L44 182 L${50 + cinch} 130 L50 60 Z`} fill={fb} />
            <path d="M101 30 L120 72 L139 30 L132 30 L120 56 L108 30 Z" fill={lining} stroke="none" />
            {hasW && <path d={`M${breakX} 124 L120 72 L${240 - breakX} 124 L132 150 L120 156 L108 150 Z`} fill={shade(base, 0.12)} />}
            {hasW && [104, 116, 128].map((y) => <circle key={y} cx="120" cy={y} r="1.8" fill={dark} />)}
            <path d={`M70 40 L101 30 L120 72 L139 30 L170 40 L190 60 L${190 - cinch} 130 L196 182 L170 202 L120 208 L70 202 L44 182 L${50 + cinch} 130 L50 60 Z`} fill={`url(#${id}p)`} stroke="none" />
            <path d={`M70 40 L101 30 L120 72 L139 30 L170 40 L190 60 L${190 - cinch} 130 L196 182 L170 202 L120 208 L70 202 L44 182 L${50 + cinch} 130 L50 60 Z`} fill={`url(#${id}l)`} stroke="none" />
            <g transform={db ? 'translate(-6,0)' : undefined}><path d={lapelPath} fill={light} fillOpacity=".25" /><path d={lapelPath} fill="none" /></g>
            <g transform={db ? `${M} translate(-6,0)` : M}><path d={lapelPath} fill={light} fillOpacity=".25" /><path d={lapelPath} fill="none" /></g>
            <path d={`M${breakX} 124 L${db ? 108 : 120} 208`} fill="none" />
            {db
              ? [0, 1].flatMap((i) => [<circle key={`a${i}`} cx="106" cy={136 + i * 20} r="2.8" fill={dark} />, <circle key={`b${i}`} cx="134" cy={136 + i * 20} r="2.8" fill={dark} />])
              : Array.from({ length: nBtn }, (_, i) => <circle key={i} cx="118" cy={nBtn === 1 ? 140 : (nBtn === 4 ? 128 : 132) + i * (nBtn === 4 ? 15 : 18)} r="2.8" fill={dark} />)}
            <path d="M146 100 L170 98" stroke={light} strokeWidth="1.5" />
            {style.pockets === 'patch'
              ? <><rect x="62" y="152" width="34" height="30" rx="3" fill="none" /><rect x="144" y="152" width="34" height="30" rx="3" fill="none" /></>
              : style.pockets === 'slanted'
                ? <path d="M64 162 L96 154 M144 154 L176 162" stroke={light} strokeWidth="2" />
                : <path d="M64 158 L96 158 M144 158 L176 158" stroke={light} strokeWidth="2" />}
          </g>
        )}
      </g>
    </svg>
  );
}
