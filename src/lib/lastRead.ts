/**
 * "When did I last read this" — as a person would say it.
 *
 * Pure and free of database imports so jest can exercise it. Takes an explicit
 * `now` for the same reason: a formatter that reads the clock itself can only be
 * tested on the day it was written.
 */

/**
 * The two words this formatter needs, supplied by the caller.
 *
 * Passing the translator in rather than importing it keeps this file free of
 * React and of the catalogue, which is what lets jest exercise it — the same
 * reason `now` is a parameter. The shape is exactly `useT`'s, so a screen hands
 * over what it already has.
 */
export type Translate = (key: 'when.yesterday' | 'when.daysAgo', vars?: { count: number }) => string;

/**
 * How the phrasing is supplied: the two words, and the tag the platform formats
 * a date and a clock time with.
 *
 * The locale rides along rather than being left to the platform default,
 * because the two can disagree — an Arabic interface on an English phone would
 * otherwise print "yesterday" in Arabic and the fallback date in English, one
 * line apart. `localeTag` in `src/lib/i18n.ts` is what a caller passes.
 */
export type Wording = { t: Translate; locale: string };

/**
 * A clock time today, a word for the last few days, a date beyond that.
 *
 * The scale is deliberately uneven, because the usefulness of the answer is.
 * Within today the exact time matters — it tells you whether you have already
 * done your revision this morning. A week back, "3 days ago" is the whole of
 * what you want to know. Past that, only the date means anything.
 *
 * Returns null for a category that has never been read, so the caller can say
 * something more useful than "never".
 */
export function formatLastRead(
  iso: string | null,
  { t, locale }: Wording,
  now: Date = new Date(),
): string | null {
  if (!iso) return null;
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return null;

  const days = calendarDaysBetween(then, now);

  if (days <= 0) {
    return then.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  }
  if (days === 1) return t('when.yesterday');
  if (days < 7) return t('when.daysAgo', { count: days });

  return then.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

/**
 * Newest first, never-read last.
 *
 * Today puts what you touched most recently under your thumb, which is where the
 * work you are in the middle of belongs. The one rule worth spelling out is the
 * tail: a category you have **never** opened is not "least recent", it is a
 * different kind of thing, so those keep the order you arranged them in rather
 * than being scattered through the list by an absent timestamp.
 *
 * Stable, and takes a copy — the arrays it is handed come from `useLiveQuery`
 * and are not the caller's to reorder.
 */
export function byRecency<T>(rows: readonly T[], at: (row: T) => string | null): T[] {
  return rows.map((row, i) => ({ row, i })).sort((a, b) => {
    const x = at(a.row);
    const y = at(b.row);
    if (x === y) return a.i - b.i;
    if (x === null) return 1;
    if (y === null) return -1;
    // ISO instants, so lexicographic order is chronological order.
    return x < y ? 1 : -1;
  }).map((e) => e.row);
}

/**
 * Whole calendar days from `a` to `b`, ignoring the time of day.
 *
 * Counting calendar days rather than 24-hour spans is what makes "yesterday"
 * mean yesterday: reading at 11pm and checking at 7am is nine hours ago and one
 * day ago, and the second is the one a person means.
 */
function calendarDaysBetween(a: Date, b: Date): number {
  const dayA = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const dayB = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((dayB - dayA) / 86_400_000);
}

/**
 * What to write into `lastReadAt` when pages are logged.
 *
 * It was always "now" — so pages written down this morning as read
 * **yesterday** made Today's card say "10:06 AM", and moved the category to the
 * top as though it had just been read. Found in the 2026-10-16 sweep.
 *
 *  - Read today (or no date given): now.
 *  - Read on an earlier named day: noon of that day, the honest middle of a day
 *    whose hour nobody said — but never older than what is already there,
 *    because a later reading should not be un-done by logging an earlier one.
 *  - Read "before today" with no day at all: left as it is; there is no day to
 *    put, and none of the reading it marks happened recently.
 */
export function stampFor(input: {
  date: string | undefined;
  today: string;
  existing: string | null;
  now: string;
  earlier?: boolean;
}): string | null {
  const { date, today, existing, now, earlier } = input;
  if (earlier) return existing;
  if (!date || date >= today) return now;
  const [y, m, d] = date.split('-').map(Number);
  const noon = new Date(y, m - 1, d, 12).toISOString();
  return existing && existing > noon ? existing : noon;
}
