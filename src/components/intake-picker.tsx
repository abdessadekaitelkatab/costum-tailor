'use client';
import { useState } from 'react';
import { ATELIERS, MAKES, SERVICES, makeT, type Locale } from '@ct/shared';
import { Icon } from '@/components/lux-icons';

const tile = 'group flex items-start gap-3 rounded-lg border border-line bg-white px-4 py-3.5 cursor-pointer transition hover:border-gold has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-ivory';
const ICON = { casablanca: 'pin', agadir: 'pin', costume: 'suit', retouche: 'scissors', machine: 'machine', handmade: 'needle' } as const;

/** Workshop, kind of work and (for a suit) machine or hand made — radio tiles at the top of a client form. */
export function IntakePicker({ locale, atelier, service, make, showService = true, requireMake = true }: {
  locale: Locale; atelier?: string | null; service?: string | null; make?: string | null; showService?: boolean; requireMake?: boolean;
}) {
  const t = makeT(locale);
  const [svc, setSvc] = useState(service === 'retouche' ? 'retouche' : 'costume');
  const group = (legend: string, name: string, codes: readonly string[], def: string | null | undefined, opts: { hint?: (c: string) => string; required?: boolean; onPick?: (c: string) => void } = {}) => (
    <fieldset>
      <legend className="label">{legend}</legend>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {codes.map((c) => (
          <label key={c} className={tile}>
            <input type="radio" name={name} value={c} defaultChecked={def === c} required={opts.required} className="sr-only" onChange={() => opts.onPick?.(c)} />
            <span className="mt-0.5 text-gold-dark group-has-[:checked]:text-gold-soft"><Icon name={ICON[c as keyof typeof ICON]} size={20} /></span>
            <span className="min-w-0">
              <span className="block font-medium leading-tight">{t(`work.${c}` as 'work.casablanca')}</span>
              {opts.hint && <span className="block text-xs mt-1 text-stone group-has-[:checked]:text-ivory/70 leading-snug">{opts.hint(c)}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
  return (
    <div className="space-y-5">
      {group(t('work.atelierQ'), 'atelier', ATELIERS, atelier, { required: true })}
      {showService && group(t('work.serviceQ'), 'service', SERVICES, svc, { required: true, onPick: setSvc, hint: (c) => t(c === 'costume' ? 'work.costumeHint' : 'work.retoucheHint') })}
      {(!showService || svc === 'costume') && group(t('work.makeQ'), 'make', MAKES, make, { required: requireMake, hint: (c) => t(c === 'machine' ? 'work.machineHint' : 'work.handmadeHint') })}
    </div>
  );
}
