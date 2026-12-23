import { SHOP_TZ, addDays, shopDay } from './deadlines';

/** One fitting or one deadline the team must be reminded of. */
export interface AgendaEvent {
  kind: 'fitting' | 'due';
  /** order id, or appointment id for a fitting booked without an order */
  id: string;
  order: string | null;
  client: string | null;
  atelier: string | null;
  /** exact moment, when a time was given */
  at: string | null;
  /** its shop time, "HH:MM", worked out by the server: older tablets do not know Morocco's current clock */
  time: string | null;
  /** Casablanca day, "YYYY-MM-DD" */
  day: string;
  href: string;
}
export type AgendaStage = 'tomorrow' | 'today' | 'soon' | 'now' | 'late';
export interface AgendaReminder { key: string; stage: AgendaStage; minutes: number; event: AgendaEvent }

/** "Tomorrow" and "today" reminders start at this hour, so a tablet left on does not ring at midnight. */
export const REMIND_FROM_HOUR = 9;
/** Minutes before the exact time for the last reminder. */
export const REMIND_SOON_MIN = 60;
/** A fitting keeps its reminder this long after its start. */
export const FITTING_GRACE_MIN = 30;
/** A passed deadline is reminded during this many days (older ones stay in the "late" lists). */
export const LATE_DAYS = 2;

/** Casablanca wall-clock hour and minute of an instant. */
export function shopTime(d: Date): { h: number; m: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: SHOP_TZ, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { h: Number(p.hour), m: Number(p.minute) };
}

/** The reminder an event deserves right now, or null. */
export function agendaStage(e: AgendaEvent, now: Date = new Date()): { stage: AgendaStage; minutes: number } | null {
  const today = shopDay(now);
  const awake = shopTime(now).h >= REMIND_FROM_HOUR;
  if (e.at) {
    const minutes = Math.ceil((new Date(e.at).getTime() - now.getTime()) / 60000);
    if (minutes > 0 && minutes <= REMIND_SOON_MIN) return { stage: 'soon', minutes };
    if (minutes <= 0) {
      if (e.kind === 'fitting') return minutes > -FITTING_GRACE_MIN ? { stage: 'now', minutes } : null;
      return e.day >= addDays(today, -LATE_DAYS) ? { stage: 'late', minutes } : null;
    }
  } else if (e.day < today) {
    return awake && e.kind === 'due' && e.day >= addDays(today, -LATE_DAYS) ? { stage: 'late', minutes: 0 } : null;
  }
  if (!awake) return null;
  if (e.day === today) return { stage: 'today', minutes: 0 };
  if (e.day === addDays(today, 1)) return { stage: 'tomorrow', minutes: 0 };
  return null;
}

const URGENCY: Record<AgendaStage, number> = { now: 0, soon: 1, late: 2, today: 3, tomorrow: 4 };

/** Reminders to show now, most urgent first. The key changes with the date, so a moved fitting rings again. */
export function agendaReminders(events: AgendaEvent[], now: Date = new Date()): AgendaReminder[] {
  return events.flatMap((event) => {
    const s = agendaStage(event, now);
    // "soon" and "now" are the same reminder: it does not ring a second time when the client is due to arrive
    return s ? [{ ...s, event, key: `${event.kind}:${event.id}:${event.at ?? event.day}:${s.stage === 'now' ? 'soon' : s.stage}` }] : [];
  }).sort((a, b) => URGENCY[a.stage] - URGENCY[b.stage] || (a.event.at ?? a.event.day).localeCompare(b.event.at ?? b.event.day));
}
