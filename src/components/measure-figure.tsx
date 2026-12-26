import type { Gender } from '@ct/shared';

/** Body figure with the tape position for each measurement highlighted in gold. */
const LINES: Record<string, { d: string; kind: 'loop' | 'line' }> = {
  neck: { d: 'M108 62 Q120 68 132 62', kind: 'loop' },
  shoulder: { d: 'M84 76 Q120 70 156 76', kind: 'line' },
  chest: { d: 'M86 104 Q120 112 154 104', kind: 'loop' },
  underbust: { d: 'M90 122 Q120 128 150 122', kind: 'loop' },
  waist: { d: 'M94 150 Q120 156 146 150', kind: 'loop' },
  trouser_waist: { d: 'M92 164 Q120 170 148 164', kind: 'loop' },
  hip: { d: 'M88 186 Q120 194 152 186', kind: 'loop' },
  waist_to_hip: { d: 'M150 150 L154 188', kind: 'line' },
  back: { d: 'M90 96 L150 96', kind: 'line' },
  sleeve: { d: 'M156 76 L170 132 L176 190', kind: 'line' },
  arm: { d: 'M158 104 Q166 108 172 102', kind: 'loop' },
  wrist: { d: 'M170 188 Q178 192 184 186', kind: 'loop' },
  jacket_length: { d: 'M60 62 L60 206', kind: 'line' },
  thigh: { d: 'M96 214 Q108 220 118 214', kind: 'loop' },
  knee: { d: 'M98 262 Q108 267 118 262', kind: 'loop' },
  ankle: { d: 'M100 318 Q108 322 116 318', kind: 'loop' },
  trouser_length: { d: 'M184 164 L184 326', kind: 'line' },
  inseam: { d: 'M122 206 L120 326', kind: 'line' },
};

export function MeasureFigure({ active, gender, className }: { active?: string | null; gender: Gender; className?: string }) {
  const w = gender === 'women';
  const body = w
    ? 'M108 58 Q120 64 132 58 L134 70 Q150 72 156 78 L160 100 Q156 124 148 146 Q156 168 156 190 L150 212 L130 330 L116 330 L120 216 L116 330 L102 330 L90 212 L84 190 Q84 168 92 146 Q84 124 80 100 L84 78 Q90 72 106 70 Z'
    : 'M108 58 Q120 64 132 58 L134 70 Q152 72 158 78 L160 104 Q156 130 150 156 Q154 176 154 194 L150 214 L132 330 L118 330 L120 218 L116 330 L102 330 L90 214 L86 194 Q86 176 90 156 Q84 130 80 104 L82 78 Q88 72 106 70 Z';
  return (
    <svg viewBox="0 0 240 340" className={className} role="img" aria-hidden>
      <rect width="240" height="340" fill="#EFEBE3" />
      <circle cx="120" cy="38" r="18" fill="#DCD5C8" />
      <path d={body} fill="#DCD5C8" />
      <path d="M82 80 L66 140 L58 196 L68 198 L80 142 L92 104 Z" fill="#DCD5C8" />
      <path d="M158 80 L174 140 L182 196 L172 198 L160 142 L148 104 Z" fill="#DCD5C8" />
      {Object.entries(LINES).map(([k, l]) => (
        <path key={k} d={l.d} fill="none" stroke={k === active ? '#B69A70' : '#111'} strokeOpacity={k === active ? 1 : 0.08}
          strokeWidth={k === active ? 3 : 1.2} strokeDasharray={l.kind === 'loop' && k !== active ? '3 3' : undefined} strokeLinecap="round" />
      ))}
      {active && LINES[active] && <circle r="4" fill="#B69A70"><animateMotion dur="2.4s" repeatCount="indefinite" path={LINES[active].d} /></circle>}
    </svg>
  );
}
