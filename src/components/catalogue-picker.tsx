'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CATALOGUE, catalogueDetails, catalogueNo, cataloguePhoto, catalogueSection, catalogueSlugs, catalogueTitle, findCatalogueModel, lt, makeT, type CatalogueAnswers, type CatalogueChoice, type CatalogueModel, type Locale, type TKey } from '@ct/shared';
import { startNavProgress } from './nav-progress';

const ASK: Record<CatalogueChoice, { title: TKey; yes: TKey; no: TKey }> = {
  waistcoat: { title: 'cat.waistcoat', yes: 'cat.with', no: 'cat.without' }, pleats: { title: 'cat.pleats', yes: 'cat.with', no: 'cat.without' }, leg: { title: 'cat.leg', yes: 'cat.wide', no: 'cat.straight' },
};

/** New order: type the number the client read in the printed catalogue, check the photo, answer what the page leaves open, continue. */
export function CataloguePicker({ locale, base, query, slugs, open: startOpen }: { locale: Locale; /** …/order */ base: string; query: string; /** active house models */ slugs: string[]; /** all models shown from the start */ open: boolean }) {
  const t = makeT(locale);
  const router = useRouter();
  const [typed, setTyped] = useState('');
  const [answers, setAnswers] = useState<CatalogueAnswers>({});
  const [all, setAll] = useState(startOpen);
  const [section, setSection] = useState<number | null>(null);
  const m = findCatalogueModel(typed);
  const slug = m ? catalogueSlugs(m, answers).find((s) => slugs.includes(s)) : undefined;
  const open = m ? m.choices.filter((c) => answers[c] == null) : [];
  function choose(v: string) { setTyped(v); setAnswers({}); }
  function pick(x: CatalogueModel) { choose(String(x.no)); document.getElementById('cat-h')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  function go() {
    if (!m || !slug || open.length) return;
    const q = new URLSearchParams(query);
    q.set('model', m.key);
    for (const c of m.choices) q.set(c, answers[c] ? '1' : '0');
    startNavProgress(); router.push(`${base}/${slug}?${q}`);
  }
  return (
    <section className="card p-5 md:p-6 mt-8" aria-labelledby="cat-h">
      <h2 id="cat-h" className="font-serif text-2xl scroll-mt-24">{t('cat.title')}</h2>
      <p className="text-sm text-stone mt-1">{t('cat.lead')}</p>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <div><label className="label" htmlFor="cat-no">{t('cat.number')}</label>
          <input id="cat-no" className="field !w-32 text-2xl text-center num" dir="ltr" inputMode="numeric" autoComplete="off" maxLength={6} value={typed} onChange={(e) => choose(e.target.value)} placeholder="33" aria-describedby="cat-msg" /></div>
        <button type="button" className="btn btn-ghost" aria-expanded={all} onClick={() => setAll((x) => !x)}>{all ? t('cat.hide') : t('cat.showAll', { n: CATALOGUE.length })}</button>
      </form>
      <p id="cat-msg" role="status" className={`text-sm mt-3 ${typed.trim() && !m ? 'text-danger' : 'sr-only'}`}>{typed.trim() ? (m ? `${catalogueNo(m)} ${lt(catalogueTitle(m), locale)}` : t('cat.unknown', { n: CATALOGUE.length })) : ''}</p>
      {m && (
        <div className="mt-5 grid sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)] gap-6 border-t hairline pt-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cataloguePhoto(m, 'half')} alt={lt(catalogueTitle(m), locale)} width={714} height={1000} className="w-full max-w-[220px] h-auto rounded-lg bg-white" />
          <div className="min-w-0">
            <p className="eyebrow" dir="ltr">{catalogueNo(m)}</p>
            <h3 className="font-serif text-2xl mt-1">{lt(catalogueTitle(m), locale)}</h3>
            <div className="flex gap-4 mt-4">
              <dl className="grow text-sm">{catalogueDetails(m).map((d) => <div key={d.label.fr} className="flex justify-between gap-3 border-b hairline py-1.5"><dt className="text-stone">{lt(d.label, locale)}</dt><dd className="text-end">{lt(d.value, locale)}</dd></div>)}</dl>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cataloguePhoto(m, 'fabric')} alt={t('cat.fabric')} width={374} height={560} className="hidden md:block w-24 h-36 object-cover rounded-lg shrink-0" />
            </div>
            {m.choices.map((c) => (
              <fieldset key={c} className="mt-4"><legend className="label">{t(ASK[c].title)}</legend>
                <div className="flex gap-2">{([true, false] as const).map((v) => <button key={String(v)} type="button" aria-pressed={answers[c] === v} onClick={() => setAnswers((a) => ({ ...a, [c]: v }))} className={`px-4 py-2.5 border rounded-lg text-sm min-h-11 ${answers[c] === v ? 'bg-ink text-ivory border-ink' : 'hairline bg-white hover:border-gold'}`}>{t(v ? ASK[c].yes : ASK[c].no)}</button>)}</div>
              </fieldset>
            ))}
            <button type="button" className="btn btn-primary mt-5" disabled={!slug || open.length > 0} onClick={go}>{t('cat.use', { no: catalogueNo(m) })}</button>
            {!slug && open.length === 0 && <p className="text-sm text-danger mt-2" role="alert">{t('cat.noProduct')}</p>}
          </div>
        </div>
      )}
      {all && (
        <div className="mt-5 border-t hairline pt-5">
          <div className="flex flex-wrap gap-2">{[null, ...new Set(CATALOGUE.map((x) => x.section))].map((n) => (
            <button key={String(n)} type="button" aria-pressed={section === n} onClick={() => setSection(n)} className={`px-4 py-2 border rounded-full text-sm min-h-11 ${section === n ? 'bg-ink text-ivory border-ink' : 'hairline bg-white hover:border-gold'}`}>
              {n == null ? t('cat.all') : lt(catalogueSection(CATALOGUE.find((x) => x.section === n)!), locale)} <span className="num opacity-60">{CATALOGUE.filter((x) => n == null || x.section === n).length}</span></button>
          ))}</div>
          <ul className="mt-5 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
            {CATALOGUE.filter((x) => section == null || x.section === section).map((x) => (
              <li key={x.key}><button type="button" onClick={() => pick(x)} aria-pressed={m?.key === x.key} className="block w-full text-start group">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cataloguePhoto(x, 'thumb')} alt="" loading="lazy" width={480} height={672} className={`w-full h-auto rounded-lg bg-white border group-hover:border-gold ${m?.key === x.key ? 'border-ink' : 'hairline'}`} />
                <span className="block mt-2 text-sm"><span className="font-semibold text-gold-dark" dir="ltr">{catalogueNo(x)}</span> <span className="font-medium">{lt(catalogueTitle(x), locale)}</span></span>
              </button></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
