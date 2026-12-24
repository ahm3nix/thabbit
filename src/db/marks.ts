import { and, desc, eq, gt, gte, isNotNull, sql } from 'drizzle-orm';

import { type DayStr } from '@/lib/dates';
import { type Rating } from '@/lib/srs';

import { db } from './client';
import { clearCredits } from './credit';
import { needsLogging, recordPageRead } from './reading';
import { recomputePageState } from './schedule';
import { categories, reviews, slips, type Vision } from './schema';
import { setSolid, solidFromRating } from './solid';

/**
 * How a page went, and where it went wrong.
 *
 * `reviews.rating` and `reviews.mistakes` have been in the schema since the
 * first migration and have never held anything but `3` and `0`. Auto-sync does
 * not ask how it went — deliberately, and that stays true: the fifteen seconds
 * pass, the page records itself, and nothing is put in front of anybody. What
 * changes here is that there is now somewhere for an answer to *go* when the
 * user volunteers one.
 *
 * The two are different acts and are kept separate on purpose:
 *
 *  - **A rating is a verdict**, given once, after the page. It is the number
 *    `src/lib/srs.ts` has always wanted: weak halves the half-life, strong more
 *    than doubles it. Until somebody gives one, every page is a 3 and the whole
 *    mushaf decays at the same rate, which is why the strength ramp said so
 *    little.
 *  - **A slip is an event**, marked as it happens, as many times as it happens —
 *    a row in `slips`, with its line when the page was covered. It does not
 *    touch the schedule at all. It accumulates into the one thing a
 *    rating cannot say: *this* is the page you keep stumbling on.
 *
 * Both are opt-in, and switching them off leaves `3` and `0` exactly as before.
 */

/**
 * Records how a page went, on a review that already exists.
 *
 * The id comes from the reader's own receipt, so this can only ever reach a row
 * that this session wrote — there is no path here to rating somebody's reading
 * from last March by accident.
 *
 * The schedule is rebuilt rather than nudged: half-life is path-dependent, so
 * changing a rating in place changes every value after it, and only a replay of
 * the page's surviving history gets that right. See `recomputePageState`.
 */
export async function rateReview(
  id: number,
  /** Null takes the verdict back off — see `onRate` on the entry editor. */
  rating: Rating | null,
): Promise<{ page: number } | null> {
  const [row] = await db.select().from(reviews).where(eq(reviews.id, id)).limit(1);
  if (!row) return null;
  if (row.rating === rating) return { page: row.page };

  await db.update(reviews).set({ rating }).where(eq(reviews.id, id));
  await recomputePageState([row.page]);
  // Taking a Solid verdict back takes the mark with it; any other verdict sets
  // or clears it. See `src/lib/solid.ts`.
  if (rating === null && row.rating === 3) await setSolid(row.page, false);
  else await solidFromRating(row.page, rating);
  return { page: row.page };
}

/** Rates every page one dwell recorded — a spread's two leaves go together. */
export async function rateReviews(ids: readonly number[], rating: Rating): Promise<number> {
  let rated = 0;
  for (const id of ids) {
    if (await rateReview(id, rating)) rated++;
  }
  return rated;
}

/**
 * Marks one slip against a page, as a row of its own.
 *
 * Written at once, logged page or not: a slip is about the page, and since
 * 2026-10-09 it no longer waits for a review to hang off. `line` is the line
 * just uncovered when the page is covered (1-15), null on an open page.
 *
 * Returns the new row's id, for the reader's Undo, and how many slips the page
 * now has today in this category, for its pill.
 */
export async function markSlip(input: {
  categoryId: number;
  page: number;
  date: DayStr;
  line?: number | null;
  /** `surah:ayah:word`, for a slip marked on the word itself. See `slips.word`. */
  word?: string | null;
}): Promise<{ id: number; today: number } | null> {
  const [category] = await db
    .select({ vision: categories.vision })
    .from(categories)
    .where(eq(categories.id, input.categoryId))
    .limit(1);
  if (!category) return null;

  const line = input.line != null && input.line >= 1 && input.line <= 15 ? Math.round(input.line) : null;
  const word = input.word && /^\d{1,3}:\d{1,3}:\d{1,3}$/.test(input.word) ? input.word : null;
  const [row] = await db
    .insert(slips)
    .values({ categoryId: input.categoryId, vision: category.vision, page: input.page, line, word, date: input.date })
    .returning({ id: slips.id });
  if (!row) return null;

  const [count] = await db
    .select({ n: sql<number>`count(*)` })
    .from(slips)
    .where(
      and(eq(slips.categoryId, input.categoryId), eq(slips.page, input.page), eq(slips.date, input.date)),
    );
  return { id: row.id, today: count?.n ?? 1 };
}

/** Takes one slip back — the reader's Undo, or a row removed on Tracking. */
export async function removeSlip(id: number): Promise<void> {
  await db.delete(slips).where(eq(slips.id, id));
}

/**
 * Takes back every slip on a page, on this side of the app — "I have it right
 * now". Lines too: the list is per page, so this is what clearing a row means.
 */
export async function clearPageSlips(page: number, vision: Vision): Promise<void> {
  await db.delete(slips).where(and(eq(slips.page, page), eq(slips.vision, vision)));
}

/**
 * Where the slips have gathered, one row per page.
 *
 * Summed over every round and every category on this side of the app, because
 * that is the question being asked: *which pages catch me out*, not *which
 * pages caught me out this time through*. A page you have stumbled on in three
 * separate rounds is exactly the page this list exists to surface.
 *
 * `max(date)` rides along so a hotspot from eight months ago can be told from
 * one from Tuesday, and the lines so the row can say where on the page.
 */
export function mistakesByPageQuery(vision: Vision) {
  return db
    .select({
      page: slips.page,
      mistakes: sql<number>`count(*)`,
      lastDate: sql<string>`max(${slips.date})`,
      lines: sql<string | null>`group_concat(${slips.line})`,
    })
    .from(slips)
    .where(eq(slips.vision, vision))
    .groupBy(slips.page);
}

/** Every slip on one page on this side, newest first — the sheet a Mistakes row opens. */
export function slipsOnPageQuery(page: number, vision: Vision) {
  return db
    .select({ id: slips.id, line: slips.line, word: slips.word, date: slips.date })
    .from(slips)
    .where(and(eq(slips.page, page), eq(slips.vision, vision)))
    .orderBy(desc(slips.id));
}

/**
 * Files the result of a self-tasmee' — the page and the verdict, in one act.
 * The slips were filed line by line as they were marked; see `markSlip`.
 *
 * **Reciting a page through from memory records it whole**, even for someone
 * whose daily target is three lines. The credit table exists because sitting
 * with a page for fifteen seconds says nothing about how much of it you read;
 * reciting all fifteen lines of it says exactly how much. So any part-credit
 * standing against the page is cleared and the page is logged, which is the
 * same rule `recordDwell` applies when you turn over — see the note there on
 * turning over being finishing.
 *
 * The reader files it the moment the fifteenth line is uncovered, with no
 * rating: the page is read whether or not anyone answers "how did it go", and
 * asking first is what left a fully recited page sitting as fifteen lines of
 * credit when the question was declined. The verdict, if one is given, comes
 * after through `rateReview` on the id this returns.
 *
 * Returns null when nothing could be recorded: no category chosen, or the
 * category deleted while the page was covered. The reader says so rather than
 * reporting a silent success.
 */
export async function recordTasmee(input: {
  categoryId: number;
  page: number;
  date: DayStr;
  /** Null logs the page unjudged. See above. */
  rating: Rating | null;
}): Promise<{ page: number; logged: boolean; reviewId: number } | null> {
  const [category] = await db
    .select({ roundFrom: categories.roundFrom })
    .from(categories)
    .where(eq(categories.id, input.categoryId))
    .limit(1);
  if (!category) return null;

  // Logged first, then swept: `recordPageRead` settles the credit of a page it
  // logs, and needs to see it standing to carry a mid-page bookmark to the
  // page's end. The sweep is for a page it did not log — already on today's
  // record — whose lines are part of a page that is already whole.
  // A page this round already has is not logged again — see `needsLogging`.
  const { logged } = (await needsLogging(input.categoryId, input.page, input.date))
    ? await recordPageRead({ categoryId: input.categoryId, pages: [input.page], date: input.date })
    : { logged: [] };
  await clearCredits({ categoryId: input.categoryId, pages: [input.page] });

  // Whatever row now stands for this page this round — the one just written, or
  // the one already there, so the verdict still has somewhere to go.
  const [row] = await db
    .select({ id: reviews.id })
    .from(reviews)
    .where(
      and(
        eq(reviews.categoryId, input.categoryId),
        eq(reviews.page, input.page),
        gt(reviews.id, category.roundFrom),
      ),
    )
    .orderBy(desc(reviews.id))
    .limit(1);
  if (!row) return null;

  // The slips are rows of their own already, written as each was marked.
  if (input.rating !== null) {
    await db.update(reviews).set({ rating: input.rating }).where(eq(reviews.id, row.id));
  }

  // The rating is the point of the whole exercise, and half-life is
  // path-dependent — so the page is replayed rather than nudged. See
  // `rateReview`.
  if (input.rating !== null) await recomputePageState([input.page]);
  await solidFromRating(input.page, input.rating);
  return { page: input.page, logged: logged.length > 0, reviewId: row.id };
}

/**
 * How long a page was actually open, added to whatever it has already.
 *
 * **Added, not set.** A page is commonly come back to twice in a sitting —
 * turned past and turned back, or left and reopened after a spread rotates — and
 * the honest figure is the total time in front of it, not the last visit's.
 *
 * Scoped to today, this round, this category. A visit to
 * a page whose review has not been written yet records nothing, which is right —
 * fifteen seconds is the shortest visit that counts as reading at all, and one
 * shorter than that has no row to attach a duration to.
 */
export async function addSeconds(input: {
  categoryId: number;
  page: number;
  date: DayStr;
  seconds: number;
}): Promise<void> {
  if (!Number.isFinite(input.seconds) || input.seconds <= 0) return;
  const whole = Math.round(input.seconds);

  const [category] = await db
    .select({ roundFrom: categories.roundFrom })
    .from(categories)
    .where(eq(categories.id, input.categoryId))
    .limit(1);
  if (!category) return;

  await db
    .update(reviews)
    .set({ seconds: sql`coalesce(${reviews.seconds}, 0) + ${whole}` })
    .where(
      and(
        eq(reviews.categoryId, input.categoryId),
        eq(reviews.page, input.page),
        eq(reviews.date, input.date),
        gt(reviews.id, category.roundFrom),
      ),
    );
}

/**
 * Every page duration recorded since `from`, for the usual-time figure.
 *
 * Raw values rather than an average in SQL, because the figure worth showing is
 * the **median** and SQLite has no percentile. The list is at most a few
 * thousand small integers; see `medianSeconds`.
 */
export function pageSecondsQuery(from: DayStr, vision: Vision) {
  return db
    .select({ seconds: reviews.seconds })
    .from(reviews)
    .where(and(gte(reviews.date, from), eq(reviews.vision, vision), isNotNull(reviews.seconds)));
}
