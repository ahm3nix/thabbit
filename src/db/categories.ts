import { and, asc, eq, gt, isNotNull, lt, sql } from 'drizzle-orm';

import { isOnDay, parseDays } from '@/lib/weekdays';
import { today } from '@/state/devClock';

import { db, transaction } from './client';
import { clearCredits, clearLineDays } from './credit';
import { queueReminderSync } from './reminders';
import { clearWithin } from './reset';
import {
  categories,
  categoryRanges,
  pageCredit,
  reviews,
  type Category,
  type CategoryRange,
  type NewCategory,
  type NewCategoryRange,
  type Vision,
} from './schema';

/**
 * Ordered query for the Today screen and the category manager.
 *
 * "Active" is now every category there is. It used to mean *not archived*, and
 * archiving is gone — a category is either one you have or one you deleted. The
 * name is kept because a dozen call sites read it and it still says the true
 * thing: these are the categories in play.
 */
export const activeCategoriesQuery = db
  .select()
  .from(categories)
  .orderBy(asc(categories.sortOrder), asc(categories.id));

/**
 * One main category's own list.
 *
 * Seeing and Memory keep separate lists — a "Sabaq" under each is two
 * independent categories — so every screen that shows categories asks for one
 * side at a time.
 */
export function categoriesForVisionQuery(vision: Vision) {
  return db
    .select()
    .from(categories)
    .where(eq(categories.vision, vision))
    .orderBy(asc(categories.sortOrder), asc(categories.id));
}

export const allCategoriesQuery = db
  .select()
  .from(categories)
  .orderBy(asc(categories.sortOrder), asc(categories.id));

/**
 * Every category's ranges, in one query.
 *
 * One query rather than one per category, because `useLiveQuery` subscribes per
 * query and a screen showing eight categories would otherwise hold eight
 * subscriptions that all fire on the same write. The table holds a handful of
 * rows per category; grouping them in JS costs nothing.
 */
export const allRangesQuery = db
  .select()
  .from(categoryRanges)
  .orderBy(asc(categoryRanges.categoryId), asc(categoryRanges.sortOrder), asc(categoryRanges.id));

export function categoryRangesQuery(categoryId: number) {
  return db
    .select()
    .from(categoryRanges)
    .where(eq(categoryRanges.categoryId, categoryId))
    .orderBy(asc(categoryRanges.sortOrder), asc(categoryRanges.id));
}

/** Rows grouped by the category they belong to, for a screen holding the lot. */
export function rangesByCategory(
  rows: readonly CategoryRange[] | undefined,
): Map<number, CategoryRange[]> {
  const map = new Map<number, CategoryRange[]>();
  for (const row of rows ?? []) {
    const list = map.get(row.categoryId);
    if (list) list.push(row);
    else map.set(row.categoryId, [row]);
  }
  return map;
}

export async function getCategoryRanges(categoryId: number): Promise<CategoryRange[]> {
  return categoryRangesQuery(categoryId);
}

/**
 * Replaces a category's ranges with the ones given.
 *
 * Delete-then-insert rather than a diff. The rows carry nothing of their own —
 * no history, no bookmark, nothing referring to them — so their ids are not
 * worth preserving, and a diff would be more code with more ways to leave the
 * set half-written. In one transaction, so it never can be.
 *
 * An empty list is a legitimate answer and means the whole mushaf. That is why
 * this deletes first and unconditionally: "no ranges" has to be reachable, and
 * a function that only ever inserted could not say it.
 */
export async function setCategoryRanges(
  categoryId: number,
  ranges: readonly Omit<NewCategoryRange, 'categoryId' | 'sortOrder'>[],
) {
  await transaction(async () => {
    await db.delete(categoryRanges).where(eq(categoryRanges.categoryId, categoryId));
    if (!ranges.length) return;
    await db
      .insert(categoryRanges)
      .values(ranges.map((r, i) => ({ ...r, categoryId, sortOrder: i })));
  });
}

export async function getCategory(id: number): Promise<Category | undefined> {
  const [row] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
  return row;
}

export async function countReviews(categoryId: number): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(reviews)
    .where(eq(reviews.categoryId, categoryId));
  return row?.n ?? 0;
}

/**
 * Adds a category and hands back its id.
 *
 * The id is what the ranges need — they live in their own table now, and a new
 * category's rows cannot be written until it exists. `returning` rather than
 * `last_insert_rowid()`, so this stays correct inside a transaction that writes
 * something else afterwards.
 */
export async function createCategory(input: Omit<NewCategory, 'sortOrder'>): Promise<number> {
  const [row] = await db
    .select({ next: sql<number>`coalesce(max(${categories.sortOrder}), -1) + 1` })
    .from(categories);
  const [created] = await db
    .insert(categories)
    .values({ ...input, sortOrder: row?.next ?? 0 })
    .returning({ id: categories.id });
  return created.id;
}

export async function updateCategory(id: number, patch: Partial<NewCategory>) {
  await db.update(categories).set(patch).where(eq(categories.id, id));
}

/**
 * Starts the next time through a category's range.
 *
 * Muraja'ah is the same pages again, so "finished" is a moment rather than an
 * end state. This turns the bar back to empty and the wall back to outlines
 * **without deleting anything**: the round is a watermark on the review ids, so
 * every page ever logged stays in the history, in the streaks and in the
 * heatmap, and only the three things that measure *this* time through start
 * over. That is why it is safe to offer as a plain button.
 *
 * `max(id)` is taken over the whole table rather than this category's rows: ids
 * are handed out globally and only ever go up, so the newest one anywhere is a
 * watermark nothing already written can fall on the wrong side of.
 *
 * The bookmark goes with it. A new round has not been anywhere yet, so leaving
 * "you got to page 604" standing would send the reader to the end of a range it
 * is about to work through from the beginning.
 *
 * **So does the daily target's start day**, for the same reason and more
 * urgently. The pages that pay a target down are counted inside the current
 * round; the debt is counted from the day the number was chosen. Left alone,
 * those two would be measured over different stretches of time, and a category
 * finished after three months would open its second round announcing ninety
 * pages behind on a range with nothing yet read. The number the user chose is
 * untouched — only the day it starts counting from.
 */
export async function startNextRound(id: number, from?: number): Promise<number | null> {
  const round = await transaction(async () => {
    const [category] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (!category) return null;
    // `from` is the round the caller saw. Asked twice at once — a double tap,
    // or the Fajr timer and the app opening together — the second finds the
    // round already moved on, and must not move it again.
    if (from !== undefined && category.round !== from) return null;

    const [row] = await db
      .select({ latest: sql<number>`coalesce(max(${reviews.id}), 0)` })
      .from(reviews);
    const round = category.round + 1;
    // Back to the start of the first range it tracks, or page 1 when it tracks
    // the whole mushaf and therefore has no rows.
    const [first] = await db
      .select({ fromPage: categoryRanges.fromPage })
      .from(categoryRanges)
      .where(eq(categoryRanges.categoryId, id))
      .orderBy(asc(categoryRanges.sortOrder), asc(categoryRanges.id))
      .limit(1);

    // Lines earned towards a page of the round that has just ended. Kept, they
    // would finish a page of the *new* round off work done in the old one.
    await clearCredits({ categoryId: id });

    await db
      .update(categories)
      .set({
        round,
        roundFrom: row?.latest ?? 0,
        bookmarkPage: null,
        bookmarkSurah: null,
        bookmarkAyah: null,
        dailyGoalFrom: category.dailyGoal > 0 ? today() : null,
      })
      .where(eq(categories.id, id));

    return round;
  });

  /*
   * A finished range has no reminders — see `rangeFinished` in
   * `reminderPlan.ts`, which is what stops the phone asking for pages that do
   * not exist. Another round is what puts them back, so the queue has to be
   * refilled here or a category would go quiet the day it was finished and stay
   * quiet for good.
   */
  if (round !== null) queueReminderSync();
  return round;
}

/**
 * A fresh round, on each of its days, for every category read on chosen
 * weekdays (2026-10-24: al-Kahf every Friday is the whole surah every Friday,
 * even if last Friday stopped half-way).
 *
 * A round is due when today is one of the category's days and the round it
 * is in already holds work from an earlier day — a page logged, or lines
 * earned towards one. That makes it safe to call as often as anything likes:
 * the second call on a Friday finds a round with nothing from before today in
 * it and does nothing, and so does a round that has not been started at all.
 *
 * Called from Boot on launch, on every return to the foreground and at
 * midnight, before the reminders are rebuilt.
 */
export async function startDueRounds(): Promise<void> {
  const day = today();
  const rows = await db
    .select({ id: categories.id, days: categories.days, round: categories.round, roundFrom: categories.roundFrom })
    .from(categories)
    .where(isNotNull(categories.days));
  for (const row of rows) {
    if (!parseDays(row.days) || !isOnDay(parseDays(row.days), day)) continue;
    const [old] = await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(and(eq(reviews.categoryId, row.id), gt(reviews.id, row.roundFrom), lt(reviews.date, day)))
      .limit(1);
    const [lines] = old
      ? [undefined]
      : await db
          .select({ page: pageCredit.page })
          .from(pageCredit)
          .where(and(eq(pageCredit.categoryId, row.id), lt(pageCredit.day, day)))
          .limit(1);
    if (old || lines) await startNextRound(row.id, row.round);
  }
}

/*
 * There is deliberately no "default reading category" here any more.
 *
 * The reader used to call one: with no category tapped and none remembered, it
 * took the first active row so that a session would always leave a trace. What
 * it actually did was file pages under a category chosen by sort order and move
 * that category's bookmark to a page the user had never revised there. The
 * reader now records nothing until the question is answered, and asks it — see
 * the note on the resolving effect in `app/(tabs)/read.tsx`.
 */

/**
 * Deletes a category, and answers for the pages logged under it.
 *
 * There is no archiving any more. A category with history used to be hidden
 * rather than removed — the reviews were held to outlive whatever they were
 * filed under, so the row had to stay alive to name them — and what that
 * actually produced was a second list of categories the user could not get rid
 * of. Deleting is now the only outcome, and the question the archive was
 * dodging is asked outright instead.
 *
 * `keepHistory` is that question. Kept, the pages stay in the review log with
 * no category on them: they still count towards the streak, the heatmap and the
 * strength of every page on the wall, and the history screen shows them
 * unfiled. Not kept, they go the same way `clearLoggedData` takes them —
 * including the `page_state` rebuild, which is why this defers to that function
 * rather than issuing its own delete.
 *
 * **The reviews are unhooked by hand, not by the foreign key.** The column
 * declares `onDelete: 'set null'`, but the app never turns `PRAGMA
 * foreign_keys` on, so that clause does nothing at runtime — and rows left
 * pointing at a category that no longer exists are exactly the corruption
 * `backupWarnings` was written to report.
 */
export async function removeCategory(
  id: number,
  { keepHistory = true }: { keepHistory?: boolean } = {},
): Promise<{ reviews: number }> {
  return transaction(async () => {
    const n = await countReviews(id);
    if (keepHistory) {
      await db.update(reviews).set({ categoryId: null }).where(eq(reviews.categoryId, id));
    } else {
      await clearWithin({ categoryId: id, pages: null });
    }
    // Its ranges are part of it, and the declared cascade does not fire. Nor do
    // the pages it had part-read, which belong to nobody once it is gone.
    await db.delete(categoryRanges).where(eq(categoryRanges.categoryId, id));
    await clearCredits({ categoryId: id });
    await clearLineDays({ categoryId: id });
    await db.delete(categories).where(eq(categories.id, id));
    return { reviews: n };
  });
}

/**
 * Moves a category one place up or down among the active ones, then renumbers
 * the whole list so `sortOrder` stays dense and predictable.
 */
export async function moveCategory(id: number, direction: -1 | 1) {
  const rows = await activeCategoriesQuery;
  const from = rows.findIndex((r) => r.id === id);
  const to = from + direction;
  if (from === -1 || to < 0 || to >= rows.length) return;

  const reordered = [...rows];
  [reordered[from], reordered[to]] = [reordered[to], reordered[from]];

  await transaction(async () => {
    for (const [i, row] of reordered.entries()) {
      if (row.sortOrder !== i) {
        await db.update(categories).set({ sortOrder: i }).where(eq(categories.id, row.id));
      }
    }
  });
}
