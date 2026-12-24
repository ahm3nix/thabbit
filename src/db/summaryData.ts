import { and, eq, gt, gte, sql } from 'drizzle-orm';

import { inSpans, spansProgress } from '@/lib/bookmark';
import { addDays, type DayStr } from '@/lib/dates';
import { forecastFinish, observedPace } from '@/lib/pace';
import { spansOf } from '@/lib/range';
import { currentStreak } from '@/lib/streak';
import { type SummaryCategory, type SummaryInput } from '@/lib/summary';

import { coveredPagesQuery } from './bookmark';
import { allRangesQuery, rangesByCategory, activeCategoriesQuery } from './categories';
import { db } from './client';
import { lineDays, pageCredit, reviews } from './schema';

/** How far back the shared summary looks. A month is the unit hifz is reported in. */
export const SUMMARY_DAYS = 30;

/**
 * Gathers everything the shared summary says, in one pass.
 *
 * **Read once, on the tap, rather than subscribed.** Every other screen in the
 * app uses `useLiveQuery` because it is showing you something that changes while
 * you look at it. A summary is not that: it is a snapshot, taken because you are
 * about to send it to somebody, and it has to be *consistent* far more than it
 * has to be live. Six live subscriptions would also mean six re-renders of a
 * screen whose only job is to hand the text to the share sheet.
 *
 * The arithmetic is the tracking screen's own — `spansProgress` for how far
 * through, `observedPace` and `forecastFinish` for the date — deliberately, so
 * the message cannot say something the app does not.
 */
export async function collectSummary(today: DayStr): Promise<SummaryInput> {
  const from = addDays(today, -(SUMMARY_DAYS - 1));

  const [categories, rangeRows, coveredRows, windowRows, dayRows, lineRows, creditRows] = await Promise.all([
    activeCategoriesQuery,
    allRangesQuery,
    coveredPagesQuery,
    // Distinct pages per category inside the window, and the day each was
    // *first* read there — the same `min(date)` the pace is measured on.
    db
      .select({
        categoryId: reviews.categoryId,
        page: reviews.page,
        firstDate: sql<string>`min(${reviews.date})`,
      })
      .from(reviews)
      // Pages written down as read before today are not the window's reading.
      .where(and(gte(reviews.date, from), eq(reviews.earlier, false)))
      .groupBy(reviews.categoryId, reviews.page),
    db.selectDistinct({ date: reviews.date }).from(reviews).where(eq(reviews.earlier, false)),
    // A day of lines is a day read — see `lineDays`.
    db.selectDistinct({ date: lineDays.date }).from(lineDays).where(gt(lineDays.lines, 0)),
    db.select().from(pageCredit),
  ]);

  const ranges = rangesByCategory(rangeRows);

  /** Pages covered this round, per category — the denominator of the progress bar. */
  const coveredBy = new Map<number, number[]>();
  for (const row of coveredRows) {
    if (row.categoryId === null) continue;
    const list = coveredBy.get(row.categoryId);
    if (list) list.push(row.page);
    else coveredBy.set(row.categoryId, [row.page]);
  }

  const windowBy = new Map<number, { page: number; firstDate: DayStr }[]>();
  for (const row of windowRows) {
    if (row.categoryId === null) continue;
    const list = windowBy.get(row.categoryId);
    const entry = { page: row.page, firstDate: row.firstDate as DayStr };
    if (list) list.push(entry);
    else windowBy.set(row.categoryId, [entry]);
  }

  const out: SummaryCategory[] = [];
  for (const c of categories) {
    const spans = spansOf(ranges.get(c.id) ?? []);
    const covered = (coveredBy.get(c.id) ?? []).filter((p) => inSpans(spans, p));
    const progress = spansProgress(spans, covered);

    /*
     * The pace is measured over the range's own pages, not over everything this
     * category logged. Reading outside the range is real revision and is counted
     * everywhere else in the app — but it does not bring the end of *this*
     * stretch any nearer, and letting it set the rate would forecast a finish
     * from work that never advances it. The tracking screen filters the same way.
     */
    const inRange = (windowBy.get(c.id) ?? []).filter((r) => inSpans(spans, r.page));
    // Lines standing on unlogged pages of the range, as Tracking counts them.
    const coveredSet = new Set(covered);
    const standing = creditRows.filter(
      (r) => r.categoryId === c.id && r.day && inSpans(spans, r.page) && !coveredSet.has(r.page),
    );
    const pace = observedPace({
      firstDates: inRange.map((r) => r.firstDate),
      today,
      lines: standing.map((r) => ({ date: r.day as DayStr, amount: r.earned })),
    });
    const readToday = inRange.some((r) => r.firstDate === today);
    const forecast = forecastFinish({
      remaining: Math.max(0, progress.remaining - standing.reduce((sum, r) => sum + r.earned, 0)),
      perDay: pace.perDay,
      today,
      readToday,
    });

    out.push({
      name: c.name,
      done: progress.done,
      total: progress.total,
      // Everything logged under this category in the window, range or not: the
      // question here is "how much reading did you do", which is a different
      // question from the one the pace answers.
      pagesInWindow: (windowBy.get(c.id) ?? []).length,
      finish: forecast?.finish ?? null,
      page: c.bookmarkPage,
    });
  }

  /** Distinct pages across every category, so one page in two categories counts once. */
  const pages = new Set(windowRows.map((r) => r.page)).size;
  const days = new Set(windowRows.map((r) => r.firstDate)).size;

  return {
    today,
    from,
    pages,
    days,
    streak: currentStreak(
      [...dayRows, ...lineRows].map((d) => d.date as DayStr),
      today,
    ),
    categories: out,
  };
}
