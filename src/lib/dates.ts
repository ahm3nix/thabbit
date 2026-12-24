/**
 * All dates in this app are plain local calendar days as `YYYY-MM-DD`. Streaks,
 * daily targets and page decay are counted in whole days, so storing instants
 * would only invite timezone bugs.
 *
 * Ported from `hifz-app (1).jsx:135-136`, but built from local date parts rather
 * than `toISOString()` — the prototype's version silently shifted the day for
 * anyone east or west of UTC.
 *
 * There is deliberately no `todayStr()` here. "Today" comes from
 * `@/state/devClock`, which honours the dev date offset; a plain helper on this
 * module would be an easy way to bypass it and log against the real date.
 */
export type DayStr = string;

export function toDayStr(d: Date): DayStr {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDay(s: DayStr): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Whole days from `a` to `b`; negative if `b` is earlier. */
export function daysBetween(a: DayStr, b: DayStr): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000);
}

export function addDays(s: DayStr, n: number): DayStr {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return toDayStr(d);
}
