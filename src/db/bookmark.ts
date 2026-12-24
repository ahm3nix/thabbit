import { and, eq, gt, gte, sql } from 'drizzle-orm';

import { type DayStr } from '@/lib/dates';
import { ratingOrDefault } from '@/lib/srs';
import { pagesCovered } from '@/lib/bookmark';
import { isValidPage } from '@/lib/mushaf';
import { pageOfAyah } from '@/lib/mushafNav';
import { endOfPage } from '@/lib/reading';
import { stampFor } from '@/lib/lastRead';
import { today } from '@/state/devClock';

import { db, transaction } from './client';
import { settleCredits } from './credit';
import { advancePageState } from './schedule';
import { categories, reviews } from './schema';

export type BookmarkInput = {
  categoryId: number;
  surah: number;
  ayah: number;
  date?: DayStr;
  /**
   * Whether to also record every page between the old bookmark and the new one.
   *
   * Now that reading records itself page by page, this is no longer something to
   * do silently: the swept pages are inferred, not observed, and mixing them
   * into the same table as real reading is only honest if the user asked for it.
   * The sheet asks. Defaults to true so a caller that doesn't care keeps the old
   * behaviour.
   */
  sweep?: boolean;
  /** Read on some earlier day, written down now — see `reviews.earlier`. */
  earlier?: boolean;
};

/**
 * Moves a category's bookmark to the ayah the user just finished on.
 *
 * Reading in the app records itself now (see `src/db/reading.ts`), so this is no
 * longer the only way pages reach the wall — it is for correcting the ayah, and
 * for reading done away from the app, on paper or in salah. Two things follow
 * from the ayah:
 *
 *  1. The bookmark is stored on the category, so the card shows it and Read
 *     reopens there.
 *  2. The pages are appended to `reviews`, dated today — either just the page
 *     the ayah sits on, or the whole stretch back to the old bookmark. Which one
 *     is the user's choice; see `sweep` above.
 *
 * Moving the bookmark *backwards* (re-reading something) records the pages
 * between the two positions all the same — going back over a passage is still
 * revision, and the user should get credit for the day.
 *
 * One transaction, so a category can never end up with a bookmark whose pages
 * were not recorded. `transaction` is the helper in `src/db/client.ts`, not
 * drizzle's — drizzle's commits before an async callback has done anything, so
 * this claim was false for as long as it used that one.
 */
export async function moveBookmark(input: BookmarkInput): Promise<{ pagesLogged: number }> {
  const date = input.date ?? today();
  const page = pageOfAyah(input.surah, input.ayah);
  if (page === undefined) throw new Error('That ayah is not in the mushaf.');

  const [category] = await db
    .select()
    .from(categories)
    .where(eq(categories.id, input.categoryId))
    .limit(1);
  if (!category) throw new Error(`category ${input.categoryId} no longer exists`);

  const pages =
    input.sweep === false ? [page] : pagesCovered(category.bookmarkPage, page);

  await transaction(async () => {
    if (pages.length) {
      await db.insert(reviews).values(
        pages.map((p) => ({
          page: p,
          categoryId: category.id,
          vision: category.vision,
          // No rating is asked for, and since migration 0011 the column may
          // say so rather than claiming a 3 nobody gave. See `schema.ts`.
          rating: null,
          date,
          earlier: input.earlier ?? false,
        })),
      );
    }

    /*
     * A page logged by hand is a page read, whatever it had earned in lines.
     *
     * Only ever non-empty for a target of under a page — see
     * `src/lib/credit.ts`. Left behind, the credit would go on saying "3 of 15
     * lines" on Today for a page already on the wall, and hold the reader there
     * when the round came round again.
     */
    if (pages.length) await settleCredits({ categoryId: category.id, pages, date });

    await db
      .update(categories)
      .set({
        bookmarkSurah: input.surah,
        bookmarkAyah: input.ayah,
        bookmarkPage: page,
        // Correcting the ayah is still "I read this just now", so Today's card
        // shows a time for it the same as an auto-recorded page.
        lastReadAt: stampFor({
          date,
          today: today(),
          existing: category.lastReadAt,
          now: new Date().toISOString(),
          earlier: input.earlier,
        }),
      })
      .where(eq(categories.id, category.id));
  });

  // Logging by hand is reading, so it moves the pages' schedules on like any
  // other. See `advancePageState`: nothing used to, which is why the strength
  // cache was empty on every phone that had never had a correction made on it.
  await advancePageState({
    pages,
    vision: category.vision,
    rating: ratingOrDefault(null),
    date,
    countsTowardStrength: category.countsTowardStrength,
  });

  return { pagesLogged: pages.length };
}

/**
 * Moves a category's bookmark to a **page**, rather than to an ayah.
 *
 * The other half of the log sheet. Ayah entry answers "where exactly did I
 * stop", which is the right question when you stopped mid-page — and the wrong
 * one when the answer you are holding is simply "I read up to page 40". Every
 * hafiz holds both, so the sheet asks whichever way round the user is thinking,
 * and this is the page way.
 *
 * **The page the user typed is the page that is stored**, rather than being
 * resolved through the page's last ayah and back with `pageOfAyah`. That round
 * trip does hold for every page of the bundled mushaf — there is a test pinning
 * it — but it holds by arithmetic that has nothing to do with this: `pageOfAyah`
 * files an ayah under the page it *starts* on, so an ayah spilling over a page
 * break would answer with the page before. A number the user typed should not
 * depend on a property of the page data to survive being written down.
 *
 * The ayah stored beside it is the guess, exactly as auto-recording writes one
 * — see `isAutoBookmark`, which recognises it as the app's own and stays free
 * to recompute it.
 */
export async function moveBookmarkToPage(input: {
  categoryId: number;
  page: number;
  date?: DayStr;
  sweep?: boolean;
  earlier?: boolean;
}): Promise<{ pagesLogged: number }> {
  const date = input.date ?? today();
  if (!isValidPage(input.page)) throw new Error('That page is not in the mushaf.');

  const [category] = await db
    .select()
    .from(categories)
    .where(eq(categories.id, input.categoryId))
    .limit(1);
  if (!category) throw new Error(`category ${input.categoryId} no longer exists`);

  const pages =
    input.sweep === false ? [input.page] : pagesCovered(category.bookmarkPage, input.page);
  const end = endOfPage(input.page);

  await transaction(async () => {
    if (pages.length) {
      await db.insert(reviews).values(
        pages.map((p) => ({
          page: p,
          categoryId: category.id,
          vision: category.vision,
          rating: null,
          date,
          earlier: input.earlier ?? false,
        })),
      );
    }

    // Same as above: logging by hand settles the page outright.
    if (pages.length) await settleCredits({ categoryId: category.id, pages, date });

    await db
      .update(categories)
      .set({
        bookmarkSurah: end?.surah ?? null,
        bookmarkAyah: end?.ayah ?? null,
        bookmarkPage: input.page,
        lastReadAt: stampFor({
          date,
          today: today(),
          existing: category.lastReadAt,
          now: new Date().toISOString(),
          earlier: input.earlier,
        }),
      })
      .where(eq(categories.id, category.id));
  });

  // Logging by hand is reading, so it moves the pages' schedules on like any
  // other. See `advancePageState`: nothing used to, which is why the strength
  // cache was empty on every phone that had never had a correction made on it.
  await advancePageState({
    pages,
    vision: category.vision,
    rating: ratingOrDefault(null),
    date,
    countsTowardStrength: category.countsTowardStrength,
  });

  return { pagesLogged: pages.length };
}

/** Clears a bookmark, for a mis-typed ayah. Logged pages are left alone. */
export async function clearBookmark(categoryId: number) {
  await db
    .update(categories)
    .set({ bookmarkSurah: null, bookmarkAyah: null, bookmarkPage: null })
    .where(eq(categories.id, categoryId));
}

/**
 * Every page one category has covered this round, with the day it was first
 * covered.
 *
 * The whole of the tracking screen comes out of this one query. Grouping by page
 * gives the progress count for free — a page appears once however often it has
 * been read — and `min(date)` is the day it stopped being pages-to-go, which is
 * what the pace is measured in.
 *
 * **No longer bounded by the range in SQL.** It used to take a `from` and a `to`
 * and filter between them, which stopped being expressible the moment a category
 * could hold several ranges — an `OR` per range, rebuilt whenever one was added.
 * The group-by already caps this at 604 rows whatever the range is, so the
 * screen filters the handful it does not want with `inSpans` instead. One query
 * shape, and one place that decides what "inside the range" means.
 *
 * `sinceId` is the category's `roundFrom`: the second time through a range, the
 * bar has to start empty again or "finished" would be permanent. It is a review
 * id rather than a date because a round can turn over mid-day — see the column's
 * note in `schema.ts`. Nothing is deleted to make this happen; the rows from
 * earlier rounds are simply not this round's, and every other screen still
 * counts them.
 */
export function trackedPagesQuery(categoryId: number, sinceId = 0) {
  return db
    .select({
      page: reviews.page,
      firstDate: sql<string>`min(${reviews.date})`,
      /*
       * The day the page was first *read*, leaving out rows written down as
       * read on some earlier day — null when that is all the page has. This is
       * what the pace and the daily target count; `firstDate` is what the page
       * sheet says. See `reviews.earlier`.
       */
      readDate: sql<string | null>`min(case when ${reviews.earlier} = 0 then ${reviews.date} end)`,
    })
    .from(reviews)
    .where(and(eq(reviews.categoryId, categoryId), gt(reviews.id, sinceId)))
    .groupBy(reviews.page);
}

/**
 * Every page every category has covered, with the newest review id on it.
 *
 * `trackedPagesQuery` answers this for one category and is what Tracking uses;
 * this is the same question asked of the whole table at once, because Today
 * draws every card on screen together and one subscription per category would
 * mean eight live queries all firing on the same write.
 *
 * **The id is what makes rounds work here.** A round is a watermark on the
 * review ids (see `roundFrom` in `schema.ts`), and a page belongs to the current
 * round when *any* of its rows is above that mark — which is exactly `max(id)`
 * being above it. So one query serves categories on different rounds, with the
 * comparison done per card rather than in SQL.
 */
export const coveredPagesQuery = db
  .select({
    categoryId: reviews.categoryId,
    page: reviews.page,
    latestId: sql<number>`max(${reviews.id})`,
  })
  .from(reviews)
  .groupBy(reviews.categoryId, reviews.page);

/** Days a category has any entry on, for its streak. */
export function categoryDatesQuery(categoryId: number) {
  return db
    .selectDistinct({ date: reviews.date })
    .from(reviews)
    .where(and(eq(reviews.categoryId, categoryId), eq(reviews.earlier, false)));
}

/** Pages logged per day per category, for the merged screen's totals. */
export function categoryDailyTotalsQuery(from: DayStr) {
  return db
    .select({
      categoryId: reviews.categoryId,
      date: reviews.date,
      pages: sql<number>`count(*)`,
    })
    .from(reviews)
    .where(and(gte(reviews.date, from), eq(reviews.earlier, false)))
    .groupBy(reviews.categoryId, reviews.date);
}
