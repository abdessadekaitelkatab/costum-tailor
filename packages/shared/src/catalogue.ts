import type { LText } from './types';

/**
 * The printed client catalogue ("Costum Tailor, sélection de styles", version v2, 64 models): the client reads a number, staff type it.
 * A number never changes meaning once a catalogue is in clients' hands: add new models after the last number, or open a new version ("v3")
 * and keep this one, because saved orders point to "v2-33".
 * Photos: apps/web/public/catalogue/v2/NN-{half,full,back,fabric}.jpg and NN-thumb.webp.
 */
export const CATALOGUE_VERSION = 'v2';
export type CatalogueColor = keyof typeof COLORS;
export type CataloguePattern = keyof typeof PATTERNS;
/** What the page of the catalogue leaves open: with or without waistcoat, trousers with or without pleats, straight or wide leg. */
export type CatalogueChoice = 'waistcoat' | 'pleats' | 'leg';
export interface CatalogueModel {
  /** "v2-33", the value kept on the order */ key: string; version: string; no: number; section: number;
  color: CatalogueColor; pattern: CataloguePattern; kind: 'suit' | 'tuxedo';
  /** jacket buttons: 1 to 3 = single-breasted, 4 or 6 = double-breasted */ buttons: 1 | 2 | 3 | 4 | 6;
  lapel: 'notch' | 'peak' | 'shawl'; pockets: 'flap' | 'jetted'; fit: 'slim' | 'relaxed'; choices: CatalogueChoice[];
}

const COLORS = {
  black: { fr: 'Noir', en: 'Black', ar: 'أسود', de: 'Schwarz' }, dark_brown: { fr: 'Marron foncé', en: 'Dark brown', ar: 'بني داكن', de: 'Dunkelbraun' },
  dark_green: { fr: 'Vert foncé', en: 'Dark green', ar: 'أخضر داكن', de: 'Dunkelgrün' }, charcoal: { fr: 'Gris anthracite', en: 'Charcoal', ar: 'رمادي فحمي', de: 'Anthrazit' },
  dark_burgundy: { fr: 'Bordeaux foncé', en: 'Dark burgundy', ar: 'عنابي داكن', de: 'Dunkles Bordeaux' }, light_beige: { fr: 'Beige clair', en: 'Light beige', ar: 'بيج فاتح', de: 'Hellbeige' },
  light_grey: { fr: 'Gris clair', en: 'Light grey', ar: 'رمادي فاتح', de: 'Hellgrau' }, blue: { fr: 'Bleu', en: 'Blue', ar: 'أزرق', de: 'Blau' },
  mid_grey: { fr: 'Gris moyen', en: 'Mid grey', ar: 'رمادي متوسط', de: 'Mittelgrau' }, taupe: { fr: 'Taupe', en: 'Taupe', ar: 'رمادي بني', de: 'Taupe' },
  navy: { fr: 'Bleu marine', en: 'Navy', ar: 'كحلي', de: 'Marineblau' }, burgundy: { fr: 'Bordeaux', en: 'Burgundy', ar: 'عنابي', de: 'Bordeaux' },
  light_taupe: { fr: 'Taupe clair', en: 'Light taupe', ar: 'رمادي بني فاتح', de: 'Helles Taupe' }, brown: { fr: 'Marron', en: 'Brown', ar: 'بني', de: 'Braun' },
  olive: { fr: 'Vert olive', en: 'Olive green', ar: 'أخضر زيتوني', de: 'Olivgrün' }, sand: { fr: 'Sable', en: 'Sand', ar: 'رملي', de: 'Sand' },
} satisfies Record<string, LText>;
const PATTERNS = {
  plain: { fr: 'Uni', en: 'Plain', ar: 'سادة', de: 'Uni' }, check: { fr: 'Carreaux', en: 'Check', ar: 'مربعات', de: 'Karo' },
  houndstooth: { fr: 'Pied-de-poule', en: 'Houndstooth', ar: 'بييه دو بول', de: 'Hahnentritt' }, stripe: { fr: 'Rayures', en: 'Stripes', ar: 'خطوط', de: 'Streifen' },
} satisfies Record<string, LText>;
const SECTIONS: LText[] = [{ fr: 'Classique', en: 'Classic', ar: 'كلاسيك', de: 'Klassisch' }, { fr: 'Hiver', en: 'Winter', ar: 'شتاء', de: 'Winter' }, { fr: 'Prestige', en: 'Prestige', ar: 'فاخر', de: 'Prestige' }, { fr: 'Smoking', en: 'Tuxedo', ar: 'سموكينغ', de: 'Smoking' }];
const LAPELS = { notch: { fr: 'Cran droit', en: 'Notch', ar: 'ياقة مسننة', de: 'Fallend' }, peak: { fr: 'Cran aigu', en: 'Peak', ar: 'ياقة مدببة', de: 'Steigend' }, shawl: { fr: 'Col châle', en: 'Shawl', ar: 'ياقة شال', de: 'Schalkragen' } } satisfies Record<string, LText>;
const POCKETS = { flap: { fr: 'Droites à rabat', en: 'Straight with flap', ar: 'مستقيمة بغطاء', de: 'Gerade mit Patte' }, jetted: { fr: 'Passepoilées (sans rabat)', en: 'Jetted (no flap)', ar: 'مخفية بدون غطاء', de: 'Paspeliert (ohne Patte)' } } satisfies Record<string, LText>;
const FITS = { slim: { fr: 'Ajustée', en: 'Tailored', ar: 'ضيقة', de: 'Tailliert' }, relaxed: { fr: 'Ample', en: 'Relaxed', ar: 'واسعة', de: 'Weit' } } satisfies Record<string, LText>;

type Row = [number, number, CatalogueColor, CataloguePattern, 'suit' | 'tuxedo', CatalogueModel['buttons'], CatalogueModel['lapel'], CatalogueModel['pockets'], CatalogueModel['fit'], CatalogueChoice[]];
// number, section, colour, pattern, kind, buttons, lapel, pockets, fit, choices left open. Lapel, buttons and pockets were read on the photos.
const V2: Row[] = [
  [1, 0, "black", "plain", "suit", 2, "notch", "flap", "slim", []],
  [2, 0, "black", "plain", "suit", 6, "peak", "flap", "slim", []],
  [3, 0, "black", "plain", "suit", 2, "notch", "flap", "slim", ["leg"]],
  [4, 0, "dark_brown", "houndstooth", "suit", 2, "notch", "jetted", "slim", []],
  [5, 0, "dark_brown", "houndstooth", "suit", 2, "notch", "jetted", "slim", []],
  [6, 0, "dark_brown", "plain", "suit", 2, "notch", "flap", "slim", []],
  [7, 0, "dark_green", "plain", "suit", 6, "peak", "flap", "slim", []],
  [8, 0, "charcoal", "check", "suit", 6, "peak", "jetted", "relaxed", []],
  [9, 0, "charcoal", "check", "suit", 2, "notch", "flap", "slim", []],
  [10, 0, "charcoal", "check", "suit", 2, "notch", "flap", "slim", []],
  [11, 0, "charcoal", "houndstooth", "suit", 2, "notch", "flap", "slim", []],
  [12, 0, "charcoal", "houndstooth", "suit", 2, "notch", "jetted", "slim", []],
  [13, 0, "charcoal", "stripe", "suit", 2, "notch", "flap", "slim", []],
  [14, 0, "charcoal", "plain", "suit", 2, "notch", "jetted", "slim", []],
  [15, 0, "dark_burgundy", "plain", "suit", 2, "notch", "flap", "slim", []],
  [16, 0, "light_beige", "plain", "suit", 2, "notch", "jetted", "slim", []],
  [17, 0, "light_beige", "plain", "suit", 6, "peak", "flap", "slim", ["leg"]],
  [18, 0, "light_grey", "plain", "suit", 2, "notch", "jetted", "slim", []],
  [19, 0, "light_grey", "plain", "suit", 2, "notch", "jetted", "slim", []],
  [20, 0, "blue", "check", "suit", 2, "notch", "jetted", "slim", []],
  [21, 0, "blue", "plain", "suit", 2, "notch", "flap", "slim", []],
  [22, 0, "blue", "plain", "suit", 2, "notch", "jetted", "slim", []],
  [23, 0, "mid_grey", "check", "suit", 2, "notch", "jetted", "slim", []],
  [24, 0, "mid_grey", "plain", "suit", 2, "notch", "flap", "slim", []],
  [25, 0, "taupe", "plain", "suit", 2, "notch", "flap", "slim", []],
  [26, 0, "navy", "check", "suit", 2, "notch", "jetted", "slim", []],
  [27, 0, "navy", "check", "suit", 2, "notch", "flap", "slim", []],
  [28, 0, "navy", "check", "suit", 2, "notch", "flap", "slim", []],
  [29, 0, "navy", "houndstooth", "suit", 2, "notch", "jetted", "slim", []],
  [30, 0, "navy", "houndstooth", "suit", 2, "notch", "flap", "slim", []],
  [31, 0, "navy", "stripe", "suit", 2, "notch", "flap", "slim", []],
  [32, 0, "navy", "stripe", "suit", 2, "notch", "flap", "slim", []],
  [33, 0, "navy", "stripe", "suit", 6, "peak", "flap", "slim", []],
  [34, 0, "navy", "plain", "suit", 2, "notch", "jetted", "slim", []],
  [35, 0, "navy", "plain", "suit", 2, "notch", "flap", "slim", []],
  [36, 0, "navy", "plain", "suit", 2, "notch", "flap", "slim", []],
  [37, 1, "black", "plain", "suit", 2, "notch", "jetted", "relaxed", ["pleats"]],
  [38, 1, "black", "stripe", "suit", 6, "peak", "flap", "slim", ["waistcoat"]],
  [39, 1, "charcoal", "plain", "suit", 2, "notch", "jetted", "slim", ["pleats"]],
  [40, 1, "light_grey", "check", "suit", 6, "peak", "jetted", "slim", []],
  [41, 1, "mid_grey", "plain", "suit", 2, "notch", "jetted", "slim", []],
  [42, 1, "mid_grey", "plain", "suit", 6, "peak", "flap", "slim", []],
  [43, 1, "sand", "check", "suit", 6, "peak", "jetted", "slim", []],
  [44, 2, "black", "check", "suit", 6, "peak", "jetted", "slim", []],
  [45, 2, "black", "plain", "suit", 2, "notch", "jetted", "slim", []],
  [46, 2, "black", "plain", "suit", 6, "peak", "flap", "slim", []],
  [47, 2, "light_taupe", "check", "suit", 6, "peak", "jetted", "slim", []],
  [48, 2, "light_taupe", "plain", "suit", 6, "peak", "jetted", "slim", []],
  [49, 2, "light_taupe", "plain", "suit", 6, "peak", "flap", "slim", []],
  [50, 2, "brown", "check", "suit", 6, "peak", "jetted", "slim", []],
  [51, 2, "olive", "plain", "suit", 3, "notch", "flap", "relaxed", []],
  [52, 2, "navy", "check", "suit", 2, "notch", "jetted", "slim", []],
  [53, 2, "navy", "plain", "suit", 2, "notch", "jetted", "slim", []],
  [54, 2, "sand", "check", "suit", 6, "peak", "jetted", "slim", []],
  [55, 3, "burgundy", "plain", "tuxedo", 4, "shawl", "jetted", "slim", []],
  [56, 3, "black", "plain", "tuxedo", 1, "shawl", "jetted", "slim", ["waistcoat", "pleats"]],
  [57, 3, "black", "plain", "tuxedo", 1, "peak", "jetted", "slim", ["waistcoat", "pleats"]],
  [58, 3, "black", "plain", "tuxedo", 6, "peak", "jetted", "slim", ["pleats"]],
  [59, 3, "black", "plain", "tuxedo", 1, "shawl", "jetted", "slim", []],
  [60, 3, "black", "plain", "tuxedo", 1, "notch", "flap", "slim", ["pleats"]],
  [61, 3, "dark_brown", "plain", "tuxedo", 6, "peak", "flap", "slim", []],
  [62, 3, "navy", "plain", "tuxedo", 1, "peak", "jetted", "slim", ["waistcoat"]],
  [63, 3, "navy", "plain", "tuxedo", 1, "shawl", "jetted", "slim", ["waistcoat"]],
  [64, 3, "navy", "plain", "tuxedo", 6, "peak", "jetted", "slim", []],
];
export const CATALOGUE: CatalogueModel[] = V2.map(([no, section, color, pattern, kind, buttons, lapel, pockets, fit, choices]) => ({ key: `v2-${no}`, version: 'v2', no, section, color, pattern, kind, buttons, lapel, pockets, fit, choices }));

const BY_KEY = new Map(CATALOGUE.map((m) => [m.key, m]));
/** The model saved on an order line ("v2-33"); null when there is none. */
export const catalogueModel = (key: string | null | undefined): CatalogueModel | null => (key ? BY_KEY.get(key) ?? null : null);
/** What staff type, as the client says it: "33", "033", "N° 33", "n33". Null when the catalogue has no such number. */
export function findCatalogueModel(typed: string, version = CATALOGUE_VERSION): CatalogueModel | null {
  // Arabic-Indic digits come out of an Arabic keyboard
  const s = typed.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).trim();
  const m = /^(?:n\s*[°ºo.]?\s*)?0*(\d{1,3})$/i.exec(s);
  return m ? BY_KEY.get(`${version}-${Number(m[1])}`) ?? null : null;
}
const SATIN = new Set(['v2-56', 'v2-57', 'v2-58', 'v2-60', 'v2-61', 'v2-62', 'v2-63', 'v2-64']);
const isDouble = (m: CatalogueModel) => m.buttons >= 4;
const pad = (n: number) => String(n).padStart(2, '0');
export const catalogueNo = (m: CatalogueModel) => `N° ${pad(m.no)}`;
export type CataloguePhoto = 'half' | 'full' | 'back' | 'fabric' | 'thumb';
export const cataloguePhoto = (m: CatalogueModel, k: CataloguePhoto) => `/catalogue/${m.version}/${pad(m.no)}-${k}.${k === 'thumb' ? 'webp' : 'jpg'}`;

const each = (f: (l: 'fr' | 'en' | 'ar' | 'de') => string): LText => ({ fr: f('fr'), en: f('en'), ar: f('ar'), de: f('de') });
const KIND = {
  suit: [{ fr: 'Costume droit', en: 'Single-breasted suit', ar: 'بدلة بصف واحد', de: 'Einreihiger Anzug' }, { fr: 'Costume croisé', en: 'Double-breasted suit', ar: 'بدلة بصفين', de: 'Zweireihiger Anzug' }],
  tuxedo: [{ fr: 'Smoking droit', en: 'Single-breasted tuxedo', ar: 'سموكينغ بصف واحد', de: 'Einreihiger Smoking' }, { fr: 'Smoking croisé', en: 'Double-breasted tuxedo', ar: 'سموكينغ بصفين', de: 'Zweireihiger Smoking' }],
} as const;
/** "Costume croisé · Bleu marine, rayures" */
export const catalogueTitle = (m: CatalogueModel): LText => each((l) => `${KIND[m.kind][isDouble(m) ? 1 : 0][l]} · ${COLORS[m.color][l]}${m.pattern === 'plain' ? '' : `${l === 'ar' ? '،' : ','} ${l === 'de' ? PATTERNS[m.pattern][l] : PATTERNS[m.pattern][l].toLowerCase()}`}`);
export const catalogueSection = (m: CatalogueModel): LText => SECTIONS[m.section];
/** The details of the catalogue page, label and value, for the workshop. */
export function catalogueDetails(m: CatalogueModel): { label: LText; value: LText }[] {
  const db = isDouble(m);
  return [
    { label: { fr: 'Collection', en: 'Collection', ar: 'المجموعة', de: 'Kollektion' }, value: SECTIONS[m.section] },
    { label: { fr: 'Couleur du modèle', en: 'Model colour', ar: 'لون الموديل', de: 'Farbe des Modells' }, value: COLORS[m.color] },
    { label: { fr: 'Motif', en: 'Pattern', ar: 'النقشة', de: 'Muster' }, value: PATTERNS[m.pattern] },
    { label: { fr: 'Veste', en: 'Jacket', ar: 'السترة', de: 'Sakko' }, value: {
      fr: `${db ? 'Croisée' : 'Droite'}, ${m.buttons} bouton${m.buttons > 1 ? 's' : ''}`, en: `${db ? 'Double' : 'Single'}-breasted, ${m.buttons} button${m.buttons > 1 ? 's' : ''}`,
      ar: `${db ? 'صفان' : 'صف واحد'}، عدد الأزرار ${m.buttons}`, de: `${db ? 'Zweireihig' : 'Einreihig'}, ${m.buttons} ${m.buttons > 1 ? 'Knöpfe' : 'Knopf'}` } },
    { label: { fr: 'Revers', en: 'Lapel', ar: 'الياقة', de: 'Revers' }, value: SATIN.has(m.key) ? each((l) => `${LAPELS[m.lapel][l]}, ${{ fr: 'satin', en: 'satin', ar: 'ساتان', de: 'Satin' }[l]}`) : LAPELS[m.lapel] },
    { label: { fr: 'Poches', en: 'Pockets', ar: 'الجيوب', de: 'Taschen' }, value: POCKETS[m.pockets] },
    { label: { fr: 'Coupe', en: 'Fit', ar: 'القصة', de: 'Schnitt' }, value: FITS[m.fit] },
  ];
}

/** Answers to the open choices: waistcoat = with one, pleats = with pleats, leg = wide leg. */
export type CatalogueAnswers = Partial<Record<CatalogueChoice, boolean>>;
/** House models (products) that can carry this catalogue model, best first: they bring the measurements and options to fill in. */
export function catalogueSlugs(m: CatalogueModel, a: CatalogueAnswers = {}): string[] {
  if (m.choices.includes('waistcoat') && a.waistcoat) return ['three-piece-suit'];
  if (m.buttons === 6) return ['double-breasted-6-suit', 'double-breasted-suit'];
  if (m.buttons === 4) return ['double-breasted-suit'];
  if (m.kind === 'tuxedo') return ['tuxedo', 'one-button-suit'];
  return m.buttons === 3 ? ['three-button-suit', 'two-button-suit'] : ['two-button-suit'];
}
/** Six buttons are the model itself: the "1 to 4 buttons" question is not asked, nor printed. */
export const catalogueSetsButtons = (m: CatalogueModel) => m.buttons === 6;
/** Options already answered by the model (option code -> value code). Staff can still change them with the client. */
export function cataloguePreset(m: CatalogueModel, a: CatalogueAnswers = {}): Record<string, string> {
  const count = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 6: '' }[m.buttons];
  return {
    ...(count ? { jacket_buttons: count } : {}), jacket_collar: isDouble(m) ? 'croise' : 'simple', lapel: m.lapel, pockets: m.pockets === 'flap' ? 'straight' : 'jetted',
    jacket_fit: m.fit === 'relaxed' ? 'comfort' : 'slim', ...(m.fit === 'relaxed' ? { trouser_fit: 'relaxed' } : {}), ...(m.no === 51 ? { vent: 'single' } : {}),
    ...(m.choices.includes('pleats') && a.pleats != null ? { trouser_front: a.pleats ? 'single_pleat' : 'flat' } : {}),
    ...(m.choices.includes('leg') && a.leg != null ? { trouser_fit: a.leg ? 'wide' : 'regular' } : {}),
  };
}
