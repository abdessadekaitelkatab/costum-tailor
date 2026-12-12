/** Lot 5: stock (fabric in metres, supplies), quality check before "Prêt", staff photos. */
export const SUPPLY_CATEGORIES = ['buttons', 'lining', 'thread', 'zip', 'canvas', 'interfacing', 'other'] as const;
export type SupplyCategory = (typeof SUPPLY_CATEGORIES)[number];
export const SUPPLY_UNITS = ['piece', 'meter', 'spool', 'box', 'pack'] as const;
export type SupplyUnit = (typeof SUPPLY_UNITS)[number];
export const STOCK_KINDS = ['purchase', 'use', 'return', 'adjust'] as const;
export type StockKind = (typeof STOCK_KINDS)[number];
export const PHOTO_KINDS = ['client', 'fabric', 'fitting', 'finished', 'issue', 'other'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

const QC_COSTUME = ['measures', 'seams', 'buttons', 'hems', 'pressing', 'finishing', 'packaging'] as const;
const QC_RETOUCHE = ['work_done', 'pressing', 'packaging'] as const;
export type QcCheck = (typeof QC_COSTUME)[number] | (typeof QC_RETOUCHE)[number];
/** Same lists as qc_required_checks() in the database. */
export function qcChecks(service: string | null | undefined): readonly QcCheck[] {
  return service === 'retouche' ? QC_RETOUCHE : QC_COSTUME;
}

export const isSupplyCategory = (x: unknown): x is SupplyCategory => (SUPPLY_CATEGORIES as readonly unknown[]).includes(x);
export const isSupplyUnit = (x: unknown): x is SupplyUnit => (SUPPLY_UNITS as readonly unknown[]).includes(x);
export const isStockKind = (x: unknown): x is StockKind => (STOCK_KINDS as readonly unknown[]).includes(x);
export const isPhotoKind = (x: unknown): x is PhotoKind => (PHOTO_KINDS as readonly unknown[]).includes(x);
