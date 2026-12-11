import { CLIENT_SOURCES, makeT, type ClientSource, type Locale } from '@ct/shared';

/** Small monochrome glyphs: no brand logos, just recognisable shapes. */
const ICON: Record<ClientSource, React.ReactNode> = {
  facebook: <path d="M14 8h2.5V5H14c-2 0-3.5 1.6-3.5 3.6V11H8v3h2.5v7h3v-7H16l.5-3h-3V8.8c0-.5.2-.8.5-.8Z" />,
  instagram: <><rect x="4" y="4" width="16" height="16" rx="4.5" /><circle cx="12" cy="12" r="3.6" /><circle cx="16.8" cy="7.2" r=".6" fill="currentColor" /></>,
  tiktok: <path d="M13.5 4v10.2a2.8 2.8 0 1 1-2.8-2.8M13.5 4c.4 2.3 2 3.9 4.5 4.1" />,
  youtube: <><rect x="3.5" y="6" width="17" height="12" rx="3.5" /><path d="m10.5 9.5 4 2.5-4 2.5z" fill="currentColor" /></>,
  google_maps: <><path d="M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21Z" /><circle cx="12" cy="10.5" r="2.2" /></>,
  google: <path d="M19.5 12.2c0-.6-.1-1.1-.2-1.7H12v3.2h4.2a3.7 3.7 0 0 1-1.6 2.4M19.5 12.2A7.5 7.5 0 1 1 17 6.6l-2.2 2.2A4.4 4.4 0 1 0 14.6 16" />,
  recommendation: <><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6" /><path d="M16 6.5h4M18 4.5v4" /></>,
  walk_by: <><path d="M4 20V9l8-5 8 5v11" /><path d="M9.5 20v-6h5v6" /></>,
  returning: <><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /></>,
  other: <><circle cx="6" cy="12" r="1.2" fill="currentColor" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /><circle cx="18" cy="12" r="1.2" fill="currentColor" /></>,
};
export function SourceIcon({ code, size = 18 }: { code: ClientSource; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICON[code]}</svg>;
}

/** "Comment nous a-t-il connus ?" — radio tiles, works without JavaScript. */
export function SourcePicker({ locale, name = 'source', defaultValue }: { locale: Locale; name?: string; defaultValue?: string | null }) {
  const t = makeT(locale);
  return (
    <fieldset>
      <legend className="label">{t('source.question')} · {t('common.optional')}</legend>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {CLIENT_SOURCES.map((c) => (
          <label key={c} className="group flex items-center gap-2.5 rounded-lg border border-line bg-white px-3 py-2.5 text-sm cursor-pointer transition hover:border-gold has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-ivory">
            <input type="radio" name={name} value={c} defaultChecked={defaultValue === c} className="sr-only" />
            <span className="text-gold-dark group-has-[:checked]:text-gold-soft"><SourceIcon code={c} /></span>
            <span className="leading-tight">{t(`source.${c}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
