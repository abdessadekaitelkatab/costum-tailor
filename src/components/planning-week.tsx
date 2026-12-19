import Link from 'next/link';
import { formatDate, makeT, type Locale } from '@ct/shared';

export type PlanEntry = { key: string; day: string; time: string | null; kind: 'fitting' | 'due' | 'appt'; title: string; meta: string; href: string; tone: '' | 'late' | 'done' };
const TAG = { fitting: ['due.fittingTag', 'bg-gold/15 text-gold-dark'], due: ['due.dueTag', 'bg-ink text-ivory'], appt: ['due.apptTag', 'bg-[#E8E0D4] text-ink'] } as const;

/** Seven day cards (Monday to Sunday) listing fittings, deadlines and appointments. */
export function PlanningWeek({ locale, days, today, byDay }: { locale: Locale; days: string[]; today: string; byDay: Map<string, PlanEntry[]> }) {
  const t = makeT(locale);
  const tag = TAG;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
      {days.map((d) => {
        const list = byDay.get(d) ?? [], isToday = d === today, past = d < today;
        return (
          <section key={d} className={`card p-3 sm:min-h-[9rem] flex flex-col ${isToday ? '!border-gold ring-1 ring-gold/40' : ''} ${past ? 'bg-[#FBF9F5]' : ''}`} aria-label={formatDate(d, locale, { weekday: 'long', day: 'numeric', month: 'long' })}>
            <header className="flex items-baseline justify-between gap-2 pb-2 mb-2 border-b border-line">
              <span className={`text-[11px] uppercase tracking-[0.14em] ${isToday ? 'text-gold-dark font-semibold' : 'text-stone'}`}>{formatDate(d, locale, { weekday: 'short' })}</span>
              <span className={`num text-lg ${isToday ? 'text-gold-dark' : ''}`}>{formatDate(d, locale, { day: 'numeric', month: 'short' })}</span>
            </header>
            {list.length === 0 ? <p className="text-xs text-stone/80 sm:m-auto sm:py-3">{t('due.nothing')}</p> : (
              <ul className="space-y-1.5">{list.map((e) => (
                <li key={e.key}>
                  <Link href={e.href} className={`block rounded-md border px-2.5 py-2 text-sm transition hover:border-gold ${e.tone === 'late' ? 'border-danger/50 bg-danger/5' : 'border-line bg-white'} ${e.tone === 'done' ? 'opacity-55' : ''}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className={`text-[10px] uppercase tracking-[0.12em] rounded px-1.5 py-0.5 whitespace-nowrap truncate min-w-0 ${e.tone === 'late' ? 'bg-danger text-ivory' : tag[e.kind][1]}`}>{e.tone === 'late' ? t('due.late') : e.tone === 'done' ? t('due.doneTag') : t(tag[e.kind][0])}</span>
                      {e.time && <span className="num text-xs text-stone">{e.time}</span>}
                    </span>
                    <span className="block font-medium truncate mt-1">{e.title}</span>
                    <span className="block text-[11px] text-stone truncate" dir="auto">{e.meta}</span>
                  </Link>
                </li>
              ))}</ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
