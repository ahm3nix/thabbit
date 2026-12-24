import { addDays, toDayStr, type DayStr } from './dates';

/**
 * The app's day begins at Fajr, not at midnight — "the reset all now comes
 * after 12am, the Islamic day begins on fajr" (2026-10-24).
 *
 * What the sources say, as checked that day: the *date* turns at Maghrib (the
 * night comes before its day — Laylat al-Qadr, the night of Jumu'ah, a month
 * begun by the crescent at sunset), while the *day* that is worked and fasted
 * runs from dawn (al-Baqarah 2:187, the white thread of dawn). For a daily
 * wird it is the second: "Whoever sleeps through his portion at night and
 * reads it between Fajr and Zuhr, it is written for him as though he read it
 * at night" (Muslim 747). So the night still belongs to the day before it,
 * and reading at 1 am counts for the evening it continues.
 *
 * Fajr needs a place. Without one the day turns at midnight, as it always did.
 */
export type FajrOf = (day: DayStr) => Date;

/** The day `now` belongs to: yesterday until today's Fajr, today from it on. */
export function dayAt(now: Date, fajrOf: FajrOf | null): DayStr {
  const cal = toDayStr(now);
  if (!fajrOf) return cal;
  const fajr = fajrOf(cal).getTime();
  // Beyond the latitudes adhan can work out a Fajr for, fall back to midnight.
  if (Number.isNaN(fajr)) return cal;
  return now.getTime() < fajr ? addDays(cal, -1) : cal;
}

/** Milliseconds from `now` until just after the day next turns. */
export function msUntilDayTurns(now: Date, fajrOf: FajrOf | null): number {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 1, 0);
  const toMidnight = midnight.getTime() - now.getTime();
  if (!fajrOf) return toMidnight;
  const cal = toDayStr(now);
  let next = fajrOf(cal).getTime();
  if (Number.isNaN(next)) return toMidnight;
  if (next <= now.getTime()) next = fajrOf(addDays(cal, 1)).getTime();
  if (Number.isNaN(next)) return toMidnight;
  return next - now.getTime() + 1000;
}
