import { addDays, parseDay, type DayStr } from './dates';

/**
 * The weekdays a category is read on — `categories.days`, asked for on
 * 2026-10-24: *"I can make a category for Jumu'ah, surah al-Kahf, it will
 * track on Friday and give multiple notifications"*.
 *
 * Days are counted the way `Date.getDay()` counts them, 0 = Sunday … 6 =
 * Saturday, and stored as `"5"` or `"0,5"`. Null — or nothing that parses —
 * is every day, which is what every category was before.
 */

export const WEEK = [0, 1, 2, 3, 4, 5, 6] as const;
export const FRIDAY = 5;

/** The days in a stored value, sorted and de-duplicated; null for every day. */
export function parseDays(value: string | null | undefined): number[] | null {
  if (!value) return null;
  const days = [...new Set(value.split(',').map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  // All seven is every day, said the long way: stored as null so the two
  // cannot behave differently anywhere.
  if (!days.length || days.length === 7) return null;
  return days.sort((a, b) => a - b);
}

/** What goes in the column: null for every day. */
export function formatDays(days: readonly number[] | null): string | null {
  return parseDays(days?.join(',') ?? null)?.join(',') ?? null;
}

/** Whether `day` is one this category is read on. Every day, when there is no list. */
export function isOnDay(days: readonly number[] | null, day: DayStr): boolean {
  return !days || days.includes(parseDay(day).getDay());
}

/** The first of its days on or after `from`. `from` itself for an every-day category. */
export function nextOnDay(days: readonly number[] | null, from: DayStr): DayStr {
  for (let i = 0; i < 7; i += 1) {
    const day = addDays(from, i);
    if (isOnDay(days, day)) return day;
  }
  return from;
}
