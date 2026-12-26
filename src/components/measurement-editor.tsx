'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Locale, MeasurementDefinition, MeasurementProfile, Part, Unit } from '@ct/shared';
import { groupByMeasure } from '@ct/shared';
import { checkMeasurement, displayDual, lt, makeT, parseDual, toUnit } from '@ct/shared';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDraft } from '@/lib/drafts';
import { DraftNotice } from './drafts';
import { MeasureFigure } from './measure-figure';
import { startNavProgress } from './nav-progress';

interface Props { locale: Locale; profile: MeasurementProfile; definitions: MeasurementDefinition[]; values: Record<string, number>; values2?: Record<string, number>; unit: Unit; focusParts?: Part[] | null; next?: string | null; defaultMode?: 'manual' | 'guided'; /** client's name, for the list of drafts */ draftDetail?: string }

export function MeasurementEditor({ locale, profile, definitions, values: initialValues, values2: initialValues2 = {}, unit: initialUnit, focusParts, next, defaultMode = 'guided', draftDetail }: Props) {
  const t = makeT(locale);
  const router = useRouter();
  const defs = useMemo(() => definitions.filter((d) => d.genders.includes(profile.gender) && (!focusParts || d.parts.some((p) => focusParts.includes(p)))).sort((a, b) => a.sort - b.sort), [definitions, profile.gender, focusParts]);
  const [unit, setUnit] = useState<Unit>(initialUnit);
  const [mode, setMode] = useState<'manual' | 'guided'>(defaultMode);
  const [raw, setRaw] = useState<Record<string, string>>(() => Object.fromEntries(defs.map((d) => [d.code, displayDual(initialValues[d.code], initialValues2[d.code], initialUnit)])));
  const [i, setI] = useState(() => Math.max(0, defs.findIndex((d) => initialValues[d.code] == null)));
  const [focus, setFocus] = useState<string | null>(defs[0]?.code ?? null);
  const [confirming, setConfirming] = useState(false);
  const [checked, setChecked] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [notes, setNotes] = useState(profile.notes ?? '');

  // kept on the device until saved: only what differs from the saved sheet, so it never hides a newer measurement
  const shown = (u: Unit) => Object.fromEntries(defs.map((d) => [d.code, displayDual(initialValues[d.code], initialValues2[d.code], u)]));
  const saved = shown(unit);
  const typed = Object.fromEntries(Object.entries(raw).filter(([k, v]) => v.trim() !== saved[k]));
  const typedNotes = notes !== (profile.notes ?? '') ? notes : null;
  const draft = useDraft({ id: `measures:${profile.id}`, label: `${t('offline.measures')} · ${profile.name}`, detail: draftDetail,
    value: Object.keys(typed).length || typedNotes !== null ? { unit, raw: typed, notes: typedNotes } : null,
    restore: (d) => { const u = d?.unit ?? initialUnit; setUnit(u); setRaw({ ...shown(u), ...d?.raw }); setNotes(d?.notes ?? profile.notes ?? ''); } });

  // one number, or two as on the paper sheet ("80-77"): the first is value_cm, the second value2_cm
  const parsed = (code: string) => parseDual(raw[code] ?? '', unit);
  const cm = (code: string) => parsed(code).a;
  const cm2 = (code: string) => parsed(code).b;
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  // staff entering the paper sheet in the shop: one click saves and moves on to the model and style (no confirmation dialog)
  const quick = defaultMode === 'manual' && !!next;
  const status = (d: MeasurementDefinition) => {
    const x = parsed(d.code);
    if (x.bad) return 'invalid' as const;
    const s1 = checkMeasurement(d, x.a);
    if (x.b == null || s1 === 'empty' || s1 === 'invalid') return s1;
    const s2 = checkMeasurement(d, x.b);
    return s2 === 'invalid' ? s2 : s1 === 'unusual' || s2 === 'unusual' ? 'unusual' as const : s1;
  };
  const done = defs.filter((d) => ['ok', 'unusual'].includes(status(d))).length;
  const invalid = defs.filter((d) => status(d) === 'invalid');
  const missing = defs.filter((d) => status(d) === 'empty');
  const unusual = defs.filter((d) => status(d) === 'unusual');

  function switchUnit(u: Unit) {
    setRaw((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => { const x = parseDual(v, unit); return [k, x.bad ? v : displayDual(x.a, x.b, u)]; })));
    setUnit(u);
  }
  const range = (d: MeasurementDefinition) => ({ min: Math.round(toUnit(d.min_cm, unit) * 10) / 10, max: Math.round(toUnit(d.max_cm, unit) * 10) / 10, unit });

  async function save() {
    const sb = supabaseBrowser(); if (!sb) return setState('error');
    setState('saving');
    const was2 = (code: string) => initialValues2[code] ?? null;
    const upserts = defs.filter((d) => ['ok', 'unusual'].includes(status(d)) && (cm(d.code) !== initialValues[d.code] || cm2(d.code) !== was2(d.code)))
      .map((d) => ({ profile_id: profile.id, definition_code: d.code, value_cm: cm(d.code)!, ...(cm2(d.code) != null || was2(d.code) != null ? { value2_cm: cm2(d.code) } : {}) }));
    const deletes = defs.filter((d) => status(d) === 'empty' && initialValues[d.code] != null).map((d) => d.code);
    const r1 = upserts.length ? await sb.from('measurement_values').upsert(upserts, { onConflict: 'profile_id,definition_code' }) : { error: null };
    const r2 = deletes.length ? await sb.from('measurement_values').delete().eq('profile_id', profile.id).in('definition_code', deletes) : { error: null };
    const n = notes.trim().slice(0, 2000);
    const r3 = n !== (profile.notes ?? '').trim() ? await sb.from('measurement_profiles').update({ notes: n || null }).eq('id', profile.id) : { error: null };
    if (r1.error || r2.error || r3.error) return setState('error');
    draft.clear();
    setState('saved'); setConfirming(false);
    router.refresh();
    if (next) { startNavProgress(); router.push(next); }
  }

  const field = (d: MeasurementDefinition, big = false) => {
    const s = status(d);
    return (
      <div key={d.code}>
        <label htmlFor={`m-${d.code}`} className={big ? 'font-serif text-3xl block mb-4' : 'label'}>{lt(d.name, locale)}</label>
        <div className="flex items-stretch">
          <div className="relative flex-1 min-w-0" dir="ltr">
            <input id={`m-${d.code}`} ref={(el) => { inputs.current[d.code] = el; }} inputMode="decimal" value={raw[d.code] ?? ''} onFocus={() => setFocus(d.code)} onChange={(e) => setRaw((r) => ({ ...r, [d.code]: e.target.value }))}
              className={`field w-full ${big ? 'text-3xl h-16 text-center' : 'pe-14'} ${s === 'invalid' ? '!border-danger' : s === 'unusual' ? '!border-gold' : ''}`} aria-invalid={s === 'invalid'} aria-describedby={`h-${d.code}`} dir="ltr" />
            {/* phones' number pad has no "-": this adds it, so "80-77" can be typed anywhere */}
            {focus === d.code && cm(d.code) != null && !/[-\/–—\s]/.test((raw[d.code] ?? '').trim()) && (
              <button type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => { setRaw((r) => ({ ...r, [d.code]: `${(r[d.code] ?? '').trim()}-` })); inputs.current[d.code]?.focus(); }}
                className={`absolute end-1.5 top-1/2 -translate-y-1/2 rounded-md border hairline bg-ivory px-2 py-1 text-xs text-stone hover:text-ink ${big ? 'text-sm' : ''}`} title={t('measure.addSecond')} aria-label={t('measure.addSecond')} dir="ltr">{t('measure.addSecondShort')}</button>
            )}
          </div>
          <span className="px-3 grid place-items-center border border-s-0 hairline bg-ivory text-sm text-stone">{unit}</span>
        </div>
        <p id={`h-${d.code}`} className="text-xs mt-1 min-h-4">
          {s === 'invalid' && <span className="text-danger">{parsed(d.code).bad ? t('measure.dualBad') : t('measure.invalid', range(d))}</span>}
          {s === 'unusual' && <span className="text-gold-dark">{t('measure.unusual')}</span>}
        </p>
      </div>
    );
  };
  const cur = defs[i];

  return (
    <div>
      <DraftNotice locale={locale} at={draft.restoredAt} onDiscard={draft.discard} />
      <div className="flex flex-wrap items-center gap-3 justify-between border-b hairline pb-4">
        <div className="flex gap-1" role="tablist" aria-label={t('measure.switchMode')}>
          {(['guided', 'manual'] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`btn btn-sm ${mode === m ? 'btn-primary' : 'btn-ghost border-line'}`}>{m === 'guided' ? t('measure.modeGuided') : t('measure.modeManual')}</button>)}
        </div>
        <div className="flex items-center gap-2 text-sm"><span className="text-stone">{t('measure.unit')}</span>
          {(['cm', 'in'] as const).map((u) => <button key={u} type="button" onClick={() => switchUnit(u)} aria-pressed={unit === u} className={`px-3 py-1.5 border ${unit === u ? 'bg-ink text-ivory border-ink' : 'hairline'}`}>{u}</button>)}
        </div>
      </div>
      <div className="mt-4" aria-label={t('measure.progress', { done, total: defs.length })}>
        <div className="flex justify-between text-xs text-stone mb-1"><span>{t('measure.progress', { done, total: defs.length })}</span>{missing.length > 0 && <span>{t('measure.missing', { n: missing.length })}</span>}</div>
        <div className="h-1 bg-line"><div className="h-1 bg-gold transition-all" style={{ width: `${defs.length ? (done / defs.length) * 100 : 0}%` }} /></div>
      </div>

      {mode === 'guided' && cur && (
        <div className="grid md:grid-cols-[minmax(0,1fr)_1.1fr] gap-10 mt-8">
          <MeasureFigure active={cur.illustration} gender={profile.gender} className="w-full max-w-sm mx-auto" />
          <div>
            <p className="eyebrow">{i + 1} / {defs.length}</p>
            <div className="mt-4">{field(cur, true)}</div>
            <h3 className="label mt-6">{t('measure.howTo')}</h3>
            <p className="leading-relaxed">{lt(cur.instructions, locale)}</p>
            <div className="mt-5 aspect-video bg-ink/90 text-ivory/70 grid place-items-center text-sm">
              {cur.video_url?.startsWith('https://') ? <a href={cur.video_url} target="_blank" rel="noopener noreferrer" className="underline">▶ {lt(cur.name, locale)}</a> : <span>▶ {t('measure.videoSoon')}</span>}
            </div>
            <p className="text-xs text-stone mt-4">{t('measure.tip')}</p>
            <div className="flex gap-3 mt-8">
              <button type="button" className="btn btn-ghost" disabled={i === 0} onClick={() => setI(i - 1)}>{t('common.previous')}</button>
              {i < defs.length - 1
                ? <button type="button" className="btn btn-primary flex-1" disabled={status(cur) === 'invalid'} onClick={() => setI(i + 1)}>{t('common.next')}</button>
                : <button type="button" className="btn btn-primary flex-1" onClick={() => setConfirming(true)}>{t('measure.saveProfile')}</button>}
            </div>
          </div>
        </div>
      )}

      {mode === 'manual' && (
        <div className="grid lg:grid-cols-[280px_1fr] gap-10 mt-8">
          <div className="hidden lg:block"><div className="sticky top-24"><MeasureFigure active={defs.find((d) => d.code === focus)?.illustration} gender={profile.gender} className="w-full" />{focus && <p className="text-sm mt-3 text-stone">{lt(defs.find((d) => d.code === focus)?.instructions, locale)}</p>}</div></div>
          <div>
            <p className="text-xs text-stone mb-4">{t('measure.dualHint')}</p>
            {groupByMeasure(defs, (d) => d.code).map(({ group, items }) => (
              <fieldset key={group} className="mb-6">
                <legend className="font-serif text-xl tracking-wide uppercase border-b border-ink w-full pb-1 mb-3">{t(`measure.group_${group}`)}</legend>
                <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2">{items.map((d) => field(d))}</div>
              </fieldset>
            ))}
            {quick && <div className="mb-2">
              <label htmlFor="m-observation" className="font-serif text-xl tracking-wide uppercase border-b border-ink w-full pb-1 mb-3 block">{t('measure.observation')}</label>
              <textarea id="m-observation" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={4} placeholder={t('measure.observationPh')} className="field min-h-28" />
            </div>}
            {quick ? (
              <>
                {invalid.length > 0 && <p className="text-danger text-sm mt-4" role="alert">{t('measure.fixFirst')}: {invalid.map((d) => lt(d.name, locale)).join(', ')}</p>}
                {state === 'error' && <p className="text-danger text-sm mt-4" role="alert">{t('common.error')}</p>}
                <button type="button" className="btn btn-primary mt-6 w-full sm:w-auto" disabled={invalid.length > 0 || state === 'saving'} onClick={save}>{state === 'saving' ? t('common.saving') : t('measure.saveAndStyle')}</button>
              </>
            ) : <button type="button" className="btn btn-primary mt-6" onClick={() => setConfirming(true)}>{t('measure.saveProfile')}</button>}
          </div>
        </div>
      )}

      {confirming && (
        <div className="fixed inset-0 z-50 bg-ink/60 grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby="cf-t">
          <div className="bg-paper max-w-lg w-full max-h-[90vh] overflow-auto p-6 md:p-8">
            <h2 id="cf-t" className="font-serif text-3xl">{t('measure.confirmTitle')}</h2>
            <p className="text-stone text-sm mt-2">{t('measure.confirmLead')}</p>
            {invalid.length > 0 && <p className="text-danger text-sm mt-3">{invalid.map((d) => lt(d.name, locale)).join(', ')}</p>}
            {missing.length > 0 && <p className="text-gold-dark text-sm mt-3">{t('measure.missing', { n: missing.length })}: {missing.map((d) => lt(d.name, locale)).join(', ')}</p>}
            {unusual.length > 0 && <p className="text-gold-dark text-sm mt-2">{t('measure.unusual')} ({unusual.map((d) => lt(d.name, locale)).join(', ')})</p>}
            <table className="table mt-4"><tbody>{defs.map((d) => <tr key={d.code}><td>{lt(d.name, locale)}</td><td className="num">{raw[d.code] ? `${raw[d.code]} ${unit}` : '—'}</td></tr>)}</tbody></table>
            <label className="flex gap-3 items-center mt-5 text-sm"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="accent-[#111]" />{t('measure.confirmCheck')}</label>
            {state === 'error' && <p className="text-danger text-sm mt-3" role="alert">{t('common.error')}</p>}
            <div className="flex gap-3 mt-6">
              <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>{t('common.back')}</button>
              <button type="button" className="btn btn-primary flex-1" disabled={!checked || invalid.length > 0 || state === 'saving'} onClick={save}>{state === 'saving' ? t('common.saving') : t('common.confirm')}</button>
            </div>
          </div>
        </div>
      )}
      {state === 'saved' && <p className="mt-4 text-ok text-sm" role="status">{t('common.saved')}</p>}
    </div>
  );
}
