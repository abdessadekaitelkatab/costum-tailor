/** The two workshops, the kind of work and how a suit is made. Labels: i18n work.<code>. */
export const ATELIERS = ['casablanca', 'agadir'] as const;
export type Atelier = (typeof ATELIERS)[number];
export const isAtelier = (x: unknown): x is Atelier => typeof x === 'string' && (ATELIERS as readonly string[]).includes(x);

export const SERVICES = ['costume', 'retouche'] as const;
export type Service = (typeof SERVICES)[number];
export const isService = (x: unknown): x is Service => typeof x === 'string' && (SERVICES as readonly string[]).includes(x);

export const MAKES = ['machine', 'handmade'] as const;
export type Make = (typeof MAKES)[number];
export const isMake = (x: unknown): x is Make => typeof x === 'string' && (MAKES as readonly string[]).includes(x);

/** One alteration line stored on orders.retouche_lines. */
export type RetoucheLine = { label: string; price: number };
