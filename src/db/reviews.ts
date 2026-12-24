import { and, eq, gte, sql } from 'drizzle-orm';

import { type DayStr } from '@/lib/dates';

import { db } from './client';
import { pageState, reviews } from './schema';

export const pageStateQuery = db.select().from(pageState);

/**
 * Read today, as opposed to written down today: everything that counts *days*
 * — streaks, the heatmap, today's tallies — leaves out pages logged as read on
 * some earlier day. See `reviews.earlier`.
 */
export const readThatDay = eq(reviews.earlier, false);

/** Every day that has any entry, for streak arithmetic. */
export const reviewDatesQuery = db.selectDistinct({ date: reviews.date }).from(reviews).where(readThatDay);

/** Pages logged per day since `from`, for streaks and the heatmap. */
export function dailyTotalsQuery(from: DayStr) {
  return db
    .select({ date: reviews.date, pages: sql<number>`count(*)` })
    .from(reviews)
    .where(and(gte(reviews.date, from), readThatDay))
    .groupBy(reviews.date);
}

/**
 * Pages logged per category since `from`, for the Stats breakdown. Grouped by id
 * so a deleted category's pages still appear — their history is never hidden.
 */
export function pagesByCategoryQuery(from: DayStr) {
  return db
    .select({ categoryId: reviews.categoryId, pages: sql<number>`count(*)` })
    .from(reviews)
    .where(and(gte(reviews.date, from), readThatDay))
    .groupBy(reviews.categoryId);
}

/**
 * Pages logged per category on one day, for the Today cards' tally rules.
 *
 * `lastAt` rides along so Today can order the day's work by when it happened.
 * It is `max(created_at)` on a grouping that already exists, not a second query
 * — and it has to come from `reviews` rather than `categories.lastReadAt`,
 * which moves when the bookmark moves and so can be newer than anything logged.
 */
export function todayByCategoryQuery(date: DayStr) {
  return db
    .select({
      categoryId: reviews.categoryId,
      pages: sql<number>`count(*)`,
      lastAt: sql<string>`max(${reviews.createdAt})`,
    })
    .from(reviews)
    .where(and(eq(reviews.date, date), readThatDay))
    .groupBy(reviews.categoryId);
}
