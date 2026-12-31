import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { chunk } from '@/lib/chunk';
import { daysBetween, type DayStr } from '@/lib/dates';
import {
  applyReview,
  ratingOrDefault,
  replaySchedule,
  type PageSchedule,
  type Rating,
} from '@/lib/srs';

import { db, transaction } from './client';
import { categories, pageState, reviews, VISIONS, type Vision } from './schema';

/**
 * `page_state` — the cache of how well every page is holding.
 *
 * Split out of `reset.ts`, where it grew up, for two reasons. The first is that
 * it stopped being only about deletion: every path that *adds* a review now
 * lands here too, through `advancePageState`. The second is circular imports —
 * `reading.ts` and `bookmark.ts` both need this, `reset.ts` reaches
 * `reminders.ts`, and `reminders.ts` reaches back into `bookmark.ts`. This
 * module depends on nothing but the client, the schema and the pure scheduler,
 * so nothing can loop through it.
 *
 * **It is a cache, and every function here can rebuild it from `reviews`.** That
 * is the property the rest of the app leans on: a crash between writing a review
 * and updating a schedule costs a stale half-life, never a lost reading, and
 * `recomputeAllPageState` puts it right.
 */

/**
 * Rebuilds `page_state` for the given pages from whatever reviews remain.
 *
 * Only reviews whose category counts toward strength are replayed — the same
 * rule `logReview` applies — so a "reading with sight" category still cannot
 * repaint the Wall. A (page, vision) with nothing left loses its row entirely,
 * which is what makes the tile go blank on the Wall.
 */
export async function recomputePages(pages: readonly number[]) {
  if (!pages.length) return;

  for (const vision of VISIONS) {
    const surviving: { page: number; rating: number | null; date: string }[] = [];
    for (const batch of chunk(pages)) {
      surviving.push(
        ...(await db
          .select({
            page: reviews.page,
            rating: reviews.rating,
            date: reviews.date,
          })
          .from(reviews)
          .innerJoin(categories, eq(reviews.categoryId, categories.id))
          .where(
            and(
              inArray(reviews.page, batch),
              eq(reviews.vision, vision),
              eq(categories.countsTowardStrength, true),
            ),
          )
          .orderBy(asc(reviews.date), asc(reviews.createdAt))),
      );
    }

    const byPage = new Map<number, { rating: Rating; date: DayStr }[]>();
    for (const row of surviving) {
      const list = byPage.get(row.page) ?? [];
      list.push({ rating: ratingOrDefault(row.rating), date: row.date as DayStr });
      byPage.set(row.page, list);
    }

    for (const page of pages) {
      const schedule = replaySchedule(byPage.get(page) ?? []);
      if (!schedule) {
        await db
          .delete(pageState)
          .where(and(eq(pageState.page, page), eq(pageState.vision, vision)));
        continue;
      }
      await db
        .insert(pageState)
        .values({ page, vision, ...schedule })
        .onConflictDoUpdate({
          target: [pageState.page, pageState.vision],
          set: { ...schedule },
        });
    }
  }
}
/**
 * Rebuilds the given pages' schedules from surviving reviews, in its own
 * transaction. For callers that removed reviews some other way — deleting a
 * single mis-tapped log, for instance.
 */
export async function recomputePageState(pages: readonly number[]) {
  if (!pages.length) return;
  await transaction(async () => {
    await recomputePages(pages);
  });
}

/**
 * Recomputes every page's schedule from the review log. Not used by the clear
 * screen, but the honest repair for a `page_state` that has drifted — and the
 * fix for a single deleted review, which historically left the cache stale.
 */
export async function recomputeAllPageState() {
  await transaction(async () => {
    const rows = await db.selectDistinct({ page: reviews.page }).from(reviews);
    const pages = rows.map((r) => r.page);
    // Pages with a cached schedule but no reviews left must be cleaned up too.
    const stale = await db.selectDistinct({ page: pageState.page }).from(pageState);
    const all = [...new Set([...pages, ...stale.map((r) => r.page)])];
    await recomputePages(all);
  });
}

/**
 * Folds newly recorded pages into their schedules — **the write that was
 * missing.**
 *
 * `page_state` is a cache of what `src/lib/srs.ts` computes, and every path in
 * this file that *removes* reviews has always rebuilt it. Nothing rebuilt it
 * when a review was **added**. `recordPageRead`, `moveBookmark` and
 * `moveBookmarkToPage` — the three functions through which every page a real
 * user has ever read arrives — inserted their rows and left the table alone, so
 * on a phone that has never had a correction made on it, `page_state` is empty.
 * Every half-life, every due date and the whole five-band ramp were being
 * computed into a table nothing wrote and nothing read.
 *
 * This is the other half. Callers pass the pages they just logged and the
 * review that logged them, and each page's schedule moves on by one step.
 *
 * **Incremental, with a guard.** Appending is what `applyReview` is for — the
 * previous schedule plus the new review — and it costs one select and one
 * upsert per page rather than replaying a page's whole history. That is only
 * sound while the new review is the *latest* one on the page, which it is for
 * everything the app does in normal use. The developer clock can break that by
 * moving the day backwards, so a review dated before the cached `lastDate`
 * falls back to a full replay of that page instead of stacking a stale
 * half-life on top of itself.
 *
 * Pages under a category that does not count toward strength are skipped
 * outright, which is the same rule `recomputePages` applies.
 */
export async function advancePageState(input: {
  pages: readonly number[];
  vision: Vision;
  rating: Rating;
  date: DayStr;
  countsTowardStrength: boolean;
}) {
  const { pages, vision, rating, date, countsTowardStrength } = input;
  if (!pages.length || !countsTowardStrength) return;

  await transaction(async () => {
    const existing = new Map<number, PageSchedule>();
    for (const batch of chunk(pages)) {
      const rows = await db
        .select()
        .from(pageState)
        .where(and(inArray(pageState.page, batch), eq(pageState.vision, vision)));
      for (const row of rows) {
        existing.set(row.page, {
          lastDate: row.lastDate as DayStr,
          rating: ratingOrDefault(row.rating),
          halfLife: row.halfLife,
          reps: row.reps,
          lapses: row.lapses,
          dueDate: row.dueDate as DayStr,
        });
      }
    }

    // Out of order — only reachable through the developer clock. Replayed
    // rather than stacked, so the cache stays what a replay would have produced.
    const outOfOrder = pages.filter((page) => {
      const prev = existing.get(page);
      return prev !== undefined && daysBetween(prev.lastDate, date) < 0;
    });

    for (const page of pages) {
      if (outOfOrder.includes(page)) continue;
      const schedule = applyReview(existing.get(page) ?? null, { rating, date });
      await db
        .insert(pageState)
        .values({ page, vision, ...schedule })
        .onConflictDoUpdate({
          target: [pageState.page, pageState.vision],
          set: { ...schedule },
        });
    }

    if (outOfOrder.length) await recomputePages(outOfOrder);
  });
}

/**
 * Every page's schedule on one side of the app, for the wall and the weak list.
 *
 * Scoped to a vision because the table is keyed by one: the same page can be
 * solid read with sight and threadbare from memory, and that gap is the whole
 * reason `page_state` has two rows per page rather than one. Tracking already
 * knows which side it is showing, so it asks for that side.
 *
 * A plain select of at most 604 rows, cheap enough to subscribe to. Only the
 * five columns the strength arithmetic reads — see `src/lib/strength.ts`, which
 * takes exactly this shape and is pure.
 */
export function pageStateForVisionQuery(vision: Vision) {
  return db
    .select({
      page: pageState.page,
      lastDate: pageState.lastDate,
      halfLife: pageState.halfLife,
      lapses: pageState.lapses,
      dueDate: pageState.dueDate,
    })
    .from(pageState)
    .where(eq(pageState.vision, vision));
}

/**
 * Rebuilds `page_state` once, for an install whose reading predates the cache
 * ever being written.
 *
 * **This is a repair, not a migration.** No column changes and no data is at
 * risk: `page_state` is derived from `reviews`, so the worst this can do is
 * recompute values that were already right. It is guarded by a settings row
 * rather than a migration number because it has to run for people who are
 * *already* on the current schema — the columns were always there; it was the
 * write that was missing.
 *
 * Skipped when there is nothing to do, which is both the common case on a fresh
 * install and the cheap one: two counts, and out.
 *
 * The caller passes `done` so this module stays free of the settings table (and
 * so the flag is written only if the rebuild actually finished). Returns how
 * many (page, vision) schedules it wrote, for the log.
 */
export async function backfillPageState(done: boolean): Promise<number> {
  if (done) return 0;

  const [{ n: reviewCount } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(reviews);
  // Nothing logged: there is nothing to rebuild, and the flag is still set so a
  // user who reads for the first time tomorrow does not pay this check forever.
  if (!reviewCount) return 0;

  const [{ n: cached } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(pageState);
  // Already populated — by corrections, by a dev seed, or by a build that had
  // the fix. Leave it alone: a rebuild would produce the same numbers, and the
  // point of the guard is that this is not worth doing twice.
  if (cached > 0) return 0;

  await recomputeAllPageState();
  const [{ n: written } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(pageState);
  return written;
}
