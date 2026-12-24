import { addDays, daysBetween, type DayStr } from './dates';

/**
 * Consecutive days ending today (or yesterday) on which anything was logged.
 *
 * Today not being logged yet doesn't break the streak — it's still early. The
 * streak only breaks once a whole day has passed with nothing in it, which is
 * what a register would show.
 */
export function currentStreak(daysLogged: Iterable<DayStr>, today: DayStr): number {
  const set = new Set(daysLogged);
  if (!set.size) return 0;

  // Start from today if it has an entry, otherwise from yesterday.
  let cursor = set.has(today) ? today : addDays(today, -1);
  if (!set.has(cursor)) return 0;

  let streak = 0;
  while (set.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Longest run of consecutive logged days anywhere in the history. */
export function longestStreak(daysLogged: Iterable<DayStr>): number {
  const days = [...new Set(daysLogged)].sort();
  if (!days.length) return 0;

  let best = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = daysBetween(days[i - 1], days[i]) === 1 ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}
