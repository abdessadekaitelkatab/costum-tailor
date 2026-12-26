import { daysToBirthday, loyaltyTier } from './loyalty';
import { qcChecks } from './stock';
import { addDays, daysBetween, isDueView, shopDay, shopDayStartIso, weekStart } from './deadlines';
import { agendaReminders, agendaStage, type AgendaEvent } from './agenda';
import { describe, it, expect } from 'vitest';
import { formatForeign, toMad, typedAmount, validRate } from './finance';
import { CATALOGUE, catalogueModel, cataloguePreset, catalogueSlugs, catalogueTitle, findCatalogueModel, receiptFileName, checkMeasurement, parseInput, parseDual, displayDual, displayValue, definitionsFor, missingFor, errorKey, makeT, formatMoney, lt, progressIndex, dictionaries } from './index';
import type { MeasurementDefinition } from './types';

const def = (code: string, genders: ('men'|'women')[], parts: ('jacket'|'trousers'|'waistcoat'|'shirt')[], sort = 0): MeasurementDefinition => ({
  code, genders, parts, name: { fr: code }, instructions: {}, illustration: null, video_url: null, min_cm: 50, max_cm: 150, typical_min_cm: 70, typical_max_cm: 130, sort, active: true });

describe('two numbers (80-77)', () => {
  it('parses and shows both numbers', () => {
    expect(parseDual('80-77', 'cm')).toEqual({ a: 80, b: 77, bad: false });
    expect(parseDual(' 80 / 77,5 ', 'cm')).toEqual({ a: 80, b: 77.5, bad: false });
    expect(parseDual('80 77', 'cm')).toEqual({ a: 80, b: 77, bad: false });
    expect(parseDual('80', 'cm')).toEqual({ a: 80, b: null, bad: false });
    expect(parseDual('80-', 'cm')).toEqual({ a: 80, b: null, bad: false });
    expect(parseDual('', 'cm')).toEqual({ a: null, b: null, bad: false });
    expect(parseDual('80-77-75', 'cm').bad).toBe(true);
    expect(parseDual('-77', 'cm').bad).toBe(true);
    expect(parseDual('80-x', 'cm').bad).toBe(true);
    expect(displayDual(80, 77, 'cm')).toBe('80-77');
    expect(displayDual(80, null, 'cm')).toBe('80');
    expect(displayDual(null, 77, 'cm')).toBe('');
  });
});

describe('measurements', () => {
  it('validates hard limits and unusual values', () => {
    expect(checkMeasurement(def('chest', ['men'], ['jacket']), 40)).toBe('invalid');
    expect(checkMeasurement(def('chest', ['men'], ['jacket']), 60)).toBe('unusual');
    expect(checkMeasurement(def('chest', ['men'], ['jacket']), 100)).toBe('ok');
    expect(checkMeasurement(def('chest', ['men'], ['jacket']), null)).toBe('empty');
  });
  it('converts inches', () => {
    expect(parseInput('40', 'in')).toBe(101.6);
    expect(parseInput('101,5', 'cm')).toBe(101.5);
    expect(parseInput('', 'cm')).toBeNull();
    expect(displayValue(101.6, 'in')).toBe('40.0');
  });
  it('selects definitions by garment', () => {
    const defs = [def('chest', ['men'], ['jacket']), def('inseam', ['men','women'], ['trousers']), def('bust', ['women'], ['jacket'])];
    expect(definitionsFor(defs, 'men', ['jacket']).map((d) => d.code)).toEqual(['chest']);
    expect(missingFor(defs, 'women', ['jacket', 'trousers'], { bust: 90 })).toEqual(['inseam']);
    expect(missingFor([...defs, { ...def('v_tour_bras', ['women'], ['jacket']), required: false }], 'women', ['jacket'], { bust: 90 })).toEqual([]);
  });
});
describe('i18n', () => {
  it('interpolates and has same keys in every language', () => {
    expect(makeT('en')('measure.progress', { done: 2, total: 5 })).toBe('2 of 5');
    const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => typeof v === 'object' && !Array.isArray(v) ? keys(v, p + k + '.') : [p + k]);
    expect(keys(dictionaries.ar).sort()).toEqual(keys(dictionaries.fr).sort());
    expect(keys(dictionaries.en).sort()).toEqual(keys(dictionaries.fr).sort());
    expect(keys(dictionaries.de).sort()).toEqual(keys(dictionaries.fr).sort());
    expect(makeT('de')('common.save')).toBe('Speichern');
  });
  it('formats MAD and localized text', () => {
    expect(formatMoney(4900, 'fr')).toMatch(/4.900 DH/);
    expect(formatMoney(4900, 'ar')).toContain('درهم');
    expect(lt({ fr: 'Veste' }, 'ar')).toBe('Veste');
  });
});
describe('errors and status', () => {
  it('maps rpc errors', () => {
    expect(errorKey('missing_measurements: chest,waist')).toEqual({ key: 'missing_measurements', detail: 'chest,waist' });
    expect(errorKey('new row violates row-level security policy').key).toBe('not_allowed');
    expect(errorKey('boom').key).toBe('generic');
  });
  it('progress index', () => { expect(progressIndex('alterations_required')).toBe(progressIndex('fitting')); });
});

describe('shop calendar (Casablanca days)', () => {
  it('adds days, counts days and finds Monday', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-01', '2026-12-11')).toBe(10);
    expect(weekStart('2026-12-11')).toBe('2026-12-07');
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
  });
  it('maps instants to Casablanca days and back', () => {
    const start = shopDayStartIso('2026-12-11');
    expect(shopDay(new Date(start))).toBe('2026-12-11');
    expect(shopDay(new Date(new Date(start).getTime() - 1000))).toBe('2026-12-10');
    expect(isDueView('late') && !isDueView('soon')).toBe(true);
  });
});

describe('loyalty and birthdays', () => {
  it('ranks clients', () => {
    expect(loyaltyTier(1, 4000)).toBe('new');
    expect(loyaltyTier(2, 8000)).toBe('regular');
    expect(loyaltyTier(5, 1000)).toBe('vip');
    expect(loyaltyTier(1, 30000)).toBe('vip');
  });
  it('counts days to the next birthday', () => {
    expect(daysToBirthday('1990-12-11', '2026-12-11')).toBe(0);
    expect(daysToBirthday('1990-12-15', '2026-12-11')).toBe(4);
    expect(daysToBirthday('1990-01-02', '2026-12-30')).toBe(3);
    expect(qcChecks('retouche')).toEqual(['work_done', 'pressing', 'packaging']);
  });
});

describe('receipt file name', () => {
  it('carries the client name and the order number', () => {
    expect(receiptFileName('Mohammed Amine Benjelloun', 'CT26-001014')).toBe('Recu-Mohammed-Amine-Benjelloun-CT26-001014.pdf');
    expect(receiptFileName('  Hélène  d’Arcy ', 'CT26-000001')).toBe('Recu-Helene-d-Arcy-CT26-000001.pdf');
    expect(receiptFileName('محمد أمين', 'CT26-000002')).toBe('Recu-محمد-أمين-CT26-000002.pdf');
    expect(receiptFileName(null, 'CT26-000003')).toBe('Recu-CT26-000003.pdf');
  });
});

describe('client catalogue', () => {
  it('finds a model by the number the client says', () => {
    for (const x of ['33', '033', ' N° 33 ', 'n33', 'No 33', '٣٣']) expect(findCatalogueModel(x)?.key).toBe('v2-33');
    for (const x of ['', '0', '65', '3.3', 'abc', '-3']) expect(findCatalogueModel(x)).toBeNull();
    expect(lt(catalogueTitle(findCatalogueModel('33')!), 'fr')).toBe('Costume croisé · Bleu marine, rayures');
  });
  it('keeps the numbers of the printed v2 catalogue, 1 to 64', () => {
    expect(CATALOGUE.map((m) => m.no)).toEqual(Array.from({ length: 64 }, (_, i) => i + 1));
    // spot checks against the printed pages
    expect([1, 16, 33, 51, 55, 64].map((n) => lt(catalogueTitle(CATALOGUE[n - 1]), 'fr'))).toEqual(['Costume droit · Noir', 'Costume droit · Beige clair', 'Costume croisé · Bleu marine, rayures', 'Costume droit · Vert olive', 'Smoking croisé · Bordeaux', 'Smoking croisé · Bleu marine']);
  });
  it('turns the open choices into the garment to order', () => {
    const m = catalogueModel('v2-56')!;
    expect(m.choices).toEqual(['waistcoat', 'pleats']);
    expect(catalogueSlugs(m, { waistcoat: true })[0]).toBe('three-piece-suit');
    expect(catalogueSlugs(m, { waistcoat: false })[0]).toBe('tuxedo');
    expect(cataloguePreset(m, { pleats: true })).toMatchObject({ jacket_buttons: 'one', lapel: 'shawl', trouser_front: 'single_pleat' });
    expect(cataloguePreset(catalogueModel('v2-33')!)).not.toHaveProperty('jacket_buttons');
  });
});

describe('fitting and deadline reminders', () => {
  // Casablanca is on UTC in December 2026 (Morocco left UTC+1 that autumn)
  const ev = (e: Partial<AgendaEvent>): AgendaEvent => ({ kind: 'fitting', id: 'o1', order: 'CT-1', client: 'A', atelier: null, at: '2026-12-24T14:00:00Z', time: '14:00', day: '2026-12-24', href: '/', ...e });
  const at = (iso: string) => new Date(iso);
  it('reminds of a fitting the day before, the same day, then one hour before', () => {
    expect(agendaStage(ev({}), at('2026-12-22T12:00:00Z'))).toBeNull();
    expect(agendaStage(ev({}), at('2026-12-23T08:59:00Z'))).toBeNull();   // 08:59, shop closed
    expect(agendaStage(ev({}), at('2026-12-23T09:00:00Z'))?.stage).toBe('tomorrow');
    expect(agendaStage(ev({}), at('2026-12-24T00:30:00Z'))).toBeNull();   // 00:30, no night ringing
    expect(agendaStage(ev({}), at('2026-12-24T09:00:00Z'))?.stage).toBe('today');
    expect(agendaStage(ev({}), at('2026-12-24T13:15:00Z'))).toEqual({ stage: 'soon', minutes: 45 });
    expect(agendaStage(ev({}), at('2026-12-24T14:10:00Z'))?.stage).toBe('now');
    expect(agendaStage(ev({}), at('2026-12-24T14:30:00Z'))).toBeNull();
  });
  it('reminds of a deadline until two days after it, with or without a time', () => {
    const d = ev({ kind: 'due', at: null });
    expect(agendaStage(d, at('2026-12-23T10:00:00Z'))?.stage).toBe('tomorrow');
    expect(agendaStage(d, at('2026-12-24T20:00:00Z'))?.stage).toBe('today');
    expect(agendaStage(d, at('2026-12-25T10:00:00Z'))?.stage).toBe('late');
    expect(agendaStage(d, at('2026-12-27T10:00:00Z'))).toBeNull();
    expect(agendaStage(ev({ kind: 'due' }), at('2026-12-24T14:01:00Z'))?.stage).toBe('late');
  });
  it('rings again when the date moves, once for soon + now, most urgent first', () => {
    const now = at('2026-12-24T13:30:00Z');
    const key = (e: AgendaEvent, n = now) => agendaReminders([e], n)[0]!.key;
    expect(key(ev({}))).not.toBe(key(ev({ at: '2026-12-24T14:15:00Z' })));
    expect(key(ev({}))).toBe(key(ev({}), at('2026-12-24T14:05:00Z')));
    expect(agendaReminders([ev({ id: 'x', at: null, day: '2026-12-25', kind: 'due' }), ev({})], now).map((r) => r.stage)).toEqual(['soon', 'tomorrow']);
  });
});

describe('payments in euro or dollar', () => {
  it('converts to dirhams and rounds a small excess to the balance', () => {
    expect(toMad(100, 'MAD', 0)).toBe(100);
    expect(toMad(100, 'EUR', 10.7, 3000)).toBe(1070);
    expect(toMad(234, 'EUR', 10.7, 2500)).toBe(2500);   // 2503.80, less than 1 € over
    expect(toMad(240, 'EUR', 10.7, 2500)).toBe(2568);   // too much: the database refuses it
  });
  it('reads and shows amounts', () => {
    expect(typedAmount('1 250,50')).toBe(1250.5);
    expect(typedAmount('')).toBe(0);
    expect(formatForeign(200, 'EUR')).toBe('200 €');
    expect(formatForeign(50.5, 'USD')).toBe('50,50 $');
    expect(validRate(0.093)).toBe(false);
  });
});
