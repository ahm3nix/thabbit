import { and, desc, eq, gt, inArray, or, sql } from 'drizzle-orm';

import { isAutoBookmark, rolledBackBookmark, type BookmarkState } from '@/lib/bookmark';
import { chunk } from '@/lib/chunk';
import { linesOf } from '@/lib/credit';
import { type DayStr } from '@/lib/dates';
import { today } from '@/state/devClock';

import { db, transaction } from './client';
import { addLineDay, clearCredits, clearLineDays } from './credit';
import { queueReminderSync } from './reminders';
import { recomputePages } from './schedule';
import { categories, lineDays, pageCredit, pageState, reviews, slips } from './schema';

/**
 * Deliberate, user-initiated deletion of logged data — scoped, not just
 * all-or-nothing. Separate from devSeed.ts because those helpers are
 * dev-build-only toys and these ship.
 *
 * The hard part is not the DELETE, it is `page_state`. That table is a *cache*
 * derived from `reviews`, and half-life is path-dependent, so removing part of a
 * page's history cannot be patched into the cached numbers — every affected
 * (page, vision) has to be rebuilt from the reviews that survive. That is what
 * `recomputePages` does, and every clear here goes through it.
 *
 * Nothing here deletes a category, a setting or the rotation anchor: clearing
 * what you logged should not throw away how the app is set up. The two writes it
 * does make to `categories` are repairs to what the delete left dangling — a
 * bookmark pointing at reading that is gone, and a daily target still counting
 * from before it went.
 */

/** Empty scope = everything. Every axis can narrow it, and they combine. */
export type ClearScope = {
  /** Only this category's reviews. null/undefined = every category. */
  categoryId?: number | null;
  /** Only these pages. null/undefined = every page. */
  pages?: readonly number[] | null;
  /**
   * Which time through the range to count. `'all'` (the default) is every row
   * ever logged; `'current'` is only this round's.
   *
   * The axis this screen was missing. A round is a watermark on the review ids
   * — nothing is deleted when one turns — so a category that has been round its
   * range once and started again still has a full wall of rows behind it, and
   * the Clear screen painted every one of them. Two pages into round 2 the wall
   * read as though the whole range had been read: the user's words were "it
   * shows that i have read it all but infact i have read it in 1 round not in
   * second round".
   *
   * Both readings are true statements about the database, which is why this is
   * a choice on the screen rather than a fix behind it. What matters is that
   * the tiles, the counts and the delete all answer the *same* one.
   *
   * `'current'` never matches rows whose category has been deleted (they belong
   * to no round), so clearing those needs `'all'`.
   */
  rounds?: 'all' | 'current';
};

/**
 * The round filter as a WHERE clause, or undefined when every round counts.
 *
 * One clause per category rather than a join: `roundFrom` differs per category
 * and one screen can be clearing across several of them at once, so the
 * comparison is written out per id — the same shape `coveredPagesQuery`'s
 * callers apply in JS.
 */
async function roundClause(scope: ClearScope) {
  if (scope.rounds !== 'current') return undefined;
  const rows = await db
    .select({ id: categories.id, roundFrom: categories.roundFrom })
    .from(categories)
    .where(scope.categoryId == null ? undefined : eq(categories.id, scope.categoryId));
  // No categories at all: "this round" is empty, and must not read as "no
  // filter" — that is the `{ pages: [] }` trap in another costume.
  if (!rows.length) return sql`0 = 1`;
  return or(
    ...rows.map((r) => and(eq(reviews.categoryId, r.id), gt(reviews.id, r.roundFrom))),
  );
}

function scopeWhere(
  scope: ClearScope,
  pages?: readonly number[],
  round?: ReturnType<typeof and>,
) {
  const clauses = [];
  if (scope.categoryId != null) clauses.push(eq(reviews.categoryId, scope.categoryId));
  if (pages?.length) clauses.push(inArray(reviews.page, [...pages]));
  if (round) clauses.push(round);
  return clauses.length ? and(...clauses) : undefined;
}

/**
 * A scope as one WHERE per statement.
 *
 * Two jobs. It batches the page list, because `inArray` binds a parameter per
 * page and a selection can legitimately be all 604. And it distinguishes "no
 * page filter" (`pages` null → one statement, every page) from "a selection that
 * happens to be empty" (→ no statements at all, so nothing matches). The old
 * single-`scopeWhere` form conflated them, which made `{ pages: [] }` — the
 * shape the screen holds before you have picked anything — mean *clear
 * everything*.
 */
function scopeBatches(
  scope: ClearScope,
  round?: ReturnType<typeof and>,
): (ReturnType<typeof scopeWhere>)[] {
  if (scope.pages == null) return [scopeWhere(scope, undefined, round)];
  const unique = [...new Set(scope.pages)];
  if (!unique.length) return [];
  return chunk(unique).map((batch) => scopeWhere(scope, batch, round));
}

/** What a given scope would destroy, so the confirmation can be specific. */
export async function countInScope(
  scope: ClearScope,
): Promise<{ reviews: number; pages: number }> {
  let n = 0;
  let pages = 0;
  const round = await roundClause(scope);
  // Batches hold disjoint page sets, so both counts add up exactly.
  for (const where of scopeBatches(scope, round)) {
    const rows = await db
      .select({
        n: sql<number>`count(*)`,
        pages: sql<number>`count(distinct ${reviews.page})`,
      })
      .from(reviews)
      .where(where);
    n += rows[0]?.n ?? 0;
    pages += rows[0]?.pages ?? 0;
  }
  return { reviews: n, pages };
}

/**
 * How many reviews sit on each page, for one category or all of them.
 *
 * The Clear screen's missing half. Every selector on it — thirty juz chips, a
 * page range, a wall of 604 tiles — used to ask the user to point at data whose
 * whereabouts the screen never showed, so an empty result looked identical to a
 * broken query. Pages with nothing logged are simply absent from the map.
 */
export async function loggedPageCounts(
  categoryId: number | null = null,
  rounds: 'all' | 'current' = 'all',
): Promise<Map<number, number>> {
  const scope: ClearScope = { categoryId, rounds };
  const round = await roundClause(scope);
  const rows = await db
    .select({ page: reviews.page, n: sql<number>`count(*)` })
    .from(reviews)
    .where(scopeWhere(scope, undefined, round))
    .groupBy(reviews.page);
  return new Map(rows.map((r) => [r.page, r.n]));
}

/**
 * Pages part-read in a scope, with their lines — what a clear of lines would
 * take, and what the Clear screen's board draws as part-filled boxes.
 *
 * The screen counted `reviews` only, so a page with nothing on it but revealed
 * lines showed as empty and the button said there was nothing to clear —
 * found in the 2026-10-16 sweep, and very likely why "clear by lines" was
 * asked for. Credits have no rounds: a page part-read is part-read now.
 */
export async function linePagesInScope(scope: ClearScope): Promise<Map<number, number>> {
  const rows = await db
    .select({ page: pageCredit.page, earned: pageCredit.earned })
    .from(pageCredit)
    .where(scope.categoryId == null ? undefined : eq(pageCredit.categoryId, scope.categoryId));
  const wanted = scope.pages == null ? null : new Set(scope.pages);
  const out = new Map<number, number>();
  for (const r of rows) {
    if (wanted && !wanted.has(r.page)) continue;
    const lines = linesOf(r.earned);
    if (lines > 0) out.set(r.page, Math.max(out.get(r.page) ?? 0, lines));
  }
  return out;
}

/**
 * Takes the lines off part-read pages in a scope and nothing else — the Clear
 * screen's "Lines only". Logged pages are left whole; each page goes through
 * `setPageLines`, which also moves back a place the lines had put mid-page.
 */
export async function clearLinesOnly(scope: ClearScope, today: DayStr): Promise<number> {
  const { setPageLines } = await import('./pageLines');
  const rows = await db
    .select({ categoryId: pageCredit.categoryId, page: pageCredit.page })
    .from(pageCredit)
    .where(scope.categoryId == null ? undefined : eq(pageCredit.categoryId, scope.categoryId));
  const wanted = scope.pages == null ? null : new Set(scope.pages);
  let cleared = 0;
  for (const r of rows) {
    if (wanted && !wanted.has(r.page)) continue;
    await setPageLines({ categoryId: r.categoryId, page: r.page, lines: 0, today });
    cleared++;
  }
  return cleared;
}

/** Totals for the whole database, for the summary at the top of the screen. */
export async function loggedDataCounts(): Promise<{ reviews: number; pages: number }> {
  const [[r], [p]] = await Promise.all([
    db.select({ n: sql<number>`count(*)` }).from(reviews),
    db.select({ n: sql<number>`count(*)` }).from(pageState),
  ]);
  return { reviews: r?.n ?? 0, pages: p?.n ?? 0 };
}

/** Pages a scope touches — collected *before* the delete, since after it they
 *  are exactly the rows that no longer exist. */
async function pagesInScope(scope: ClearScope): Promise<number[]> {
  const found = new Set<number>();
  const round = await roundClause(scope);
  for (const where of scopeBatches(scope, round)) {
    const rows = await db.selectDistinct({ page: reviews.page }).from(reviews).where(where);
    for (const r of rows) found.add(r.page);
  }
  return [...found];
}

/** Categories the scope has reviews under, collected before the delete. */
async function categoriesInScope(scope: ClearScope): Promise<number[]> {
  const found = new Set<number>();
  const round = await roundClause(scope);
  for (const where of scopeBatches(scope, round)) {
    const rows = await db.selectDistinct({ categoryId: reviews.categoryId }).from(reviews).where(where);
    for (const r of rows) if (r.categoryId !== null) found.add(r.categoryId);
  }
  return [...found];
}

/**
 * The newest entry left under a category. Ordered by `date` before `createdAt`
 * for the same reason the history list is: the developer clock can move the
 * local day without moving the instant, and the day is what the user sees.
 */
async function newestEntry(categoryId: number, roundFrom: number): Promise<{ page: number; at: string } | null> {
  const [row] = await db
    .select({ page: reviews.page, at: reviews.createdAt })
    .from(reviews)
    .where(and(eq(reviews.categoryId, categoryId), gt(reviews.id, roundFrom)))
    .orderBy(desc(reviews.date), desc(reviews.createdAt), desc(reviews.id))
    .limit(1);
  return row ?? null;
}

/** Categories whose bookmark this clear moved, and where each one landed. */
export type BookmarkFallout = {
  /** Moved back to the newest entry that survived — null means the category is empty again. */
  moved: { categoryId: number; page: number | null }[];
  /** Left standing, because the ayah on them was typed rather than guessed. */
  kept: number[];
};

/**
 * Puts every bookmark that the clear stranded back on real reading.
 *
 * Without this, clearing a page leaves the category still pointing at it, and
 * Today goes on offering a page whose reading has been deleted as the place to
 * carry on from — the screen and the log disagreeing about what happened, which
 * is exactly the thing the Wall exists to be trusted about.
 *
 * The fallback is the **newest entry left under that category**, which is what
 * "carry on from where I got to" means once the pages after it are gone.
 *
 * Two limits, both deliberate and both matching `deleteReviews`, which has had
 * this behaviour since bulk deletes existed:
 *
 *  - A bookmark still backed by a surviving entry on its own page is true, and
 *    is left alone however much else went.
 *  - A **hand-typed ayah is never recomputed** (`isAutoBookmark`). `reviews`
 *    stores no surah or ayah, so there is nothing to recover it from, and
 *    replacing the user's answer with this file's guess is worse than leaving a
 *    bookmark to be corrected. Those are named in the result so the screen can
 *    say so rather than quietly doing nothing.
 */
export async function rollBackStrandedBookmarks(
  categoryIds: readonly number[],
  /** Per category, pages whose lines were just cleared. See `clearLoggedData`. */
  linePlaces: ReadonlyMap<number, ReadonlySet<number>> = new Map(),
): Promise<BookmarkFallout> {
  const moved: BookmarkFallout['moved'] = [];
  const kept: number[] = [];

  for (const categoryId of categoryIds) {
    const [category] = await db
      .select()
      .from(categories)
      .where(eq(categories.id, categoryId))
      .limit(1);
    if (!category || category.bookmarkPage === null) continue;

    /*
     * This round only. The box on Tracking removes this round's reading of a
     * page, and the same page read in an earlier round is not where this round
     * got to: on 2026-10-28 he removed a stray 572 and the bookmark stayed on it,
     * held up by his reads of 572 on 12, 19 and 26 October — so Continue kept
     * offering 572 and every page he read after 41 was "behind" it.
     */
    const [survivingOnPage] = await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(
        and(
          eq(reviews.categoryId, categoryId),
          eq(reviews.page, category.bookmarkPage),
          gt(reviews.id, category.roundFrom),
        ),
      )
      .limit(1);
    if (survivingOnPage) continue;

    // A mid-page ayah is kept as typed — unless it was lines read that put it
    // there, and those lines are what was just cleared.
    const fromLines = linePlaces.get(categoryId)?.has(category.bookmarkPage) ?? false;
    if (!isAutoBookmark(category) && !fromLines) {
      kept.push(categoryId);
      continue;
    }

    const current: BookmarkState = {
      bookmarkPage: category.bookmarkPage,
      // Read as the page's own end, so the fall-back below treats it as a place
      // the reading put there rather than one the user typed.
      bookmarkSurah: fromLines ? null : category.bookmarkSurah,
      bookmarkAyah: fromLines ? null : category.bookmarkAyah,
      lastReadAt: category.lastReadAt,
    };
    const next = rolledBackBookmark(current, await newestEntry(categoryId, category.roundFrom));
    await db.update(categories).set(next).where(eq(categories.id, categoryId));
    moved.push({ categoryId, page: next.bookmarkPage });
  }

  return { moved, kept };
}

/**
 * Puts back, at launch, any bookmark a clear stranded before 2026-10-28, when
 * `rollBackStrandedBookmarks` still counted earlier rounds as reading — his
 * مراجعة sat on a removed 572 with pages 42-48 read after it. A no-op on every
 * category whose place stands on this round's reading.
 *
 * A place on a part-read page is skipped: lines are reading too, and the page
 * is rightly unlogged until they reach the end of it.
 */
export async function repairStrandedBookmarks(): Promise<void> {
  const placed = await db
    .select({ id: categories.id, page: categories.bookmarkPage })
    .from(categories)
    .where(sql`${categories.bookmarkPage} is not null`);
  const ids: number[] = [];
  for (const c of placed) {
    const [credit] = await db
      .select({ page: pageCredit.page })
      .from(pageCredit)
      .where(and(eq(pageCredit.categoryId, c.id), eq(pageCredit.page, c.page!)))
      .limit(1);
    if (!credit) ids.push(c.id);
  }
  if (ids.length) await transaction(() => rollBackStrandedBookmarks(ids));
}

/**
 * Starts a daily target's clock again for any category the clear left with
 * nothing read.
 *
 * The target says how many pages a day; `daily_goal_from` says since when, and
 * the pages that answer it are the ones logged in the current round. A clear
 * takes the pages and leaves the date, so a category emptied months after its
 * target was chosen would come back reading "you are 90 pages behind" with an
 * empty bar behind it — the app telling the user off for work it has just
 * agreed to forget.
 *
 * Only categories with **nothing left in this round** are touched, so a clear
 * that corrects a stray page or a bad day still leaves a real debt standing.
 * The number itself is never changed; only the day it counts from.
 */
async function restartEmptiedTargets(categoryIds: readonly number[]) {
  for (const categoryId of categoryIds) {
    const [category] = await db
      .select()
      .from(categories)
      .where(eq(categories.id, categoryId))
      .limit(1);
    if (!category || category.dailyGoal <= 0) continue;

    const [surviving] = await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(and(eq(reviews.categoryId, categoryId), gt(reviews.id, category.roundFrom)))
      .limit(1);
    if (surviving) continue;

    await db
      .update(categories)
      .set({ dailyGoalFrom: today() })
      .where(eq(categories.id, categoryId));
  }
}


/**
 * Clears logged reviews in a scope, puts back any bookmark it stranded, and
 * rebuilds the schedules of the pages it touched. An empty scope clears
 * everything.
 *
 * Returns how many reviews went and which bookmarks moved, so the caller can
 * report it rather than saying "done" and leaving you to check the Wall.
 *
 * The rows go first inside the transaction, so the worst survivable failure is a
 * stale bookmark — visible, and fixable from this same screen — rather than
 * entries that outlived a half-done delete.
 */
export async function clearLoggedData(
  scope: ClearScope = {},
): Promise<{ deleted: number; bookmarks: BookmarkFallout }> {
  const result = await transaction(() => clearWithin(scope));

  /*
   * Clearing changes both halves of what a reminder is decided on: how much was
   * read today, and how much of the range is left — and a range that was
   * finished is not finished once its pages are gone. See `rangeFinished`.
   */
  queueReminderSync();
  return result;
}

/** The clear itself, for a caller already inside a `transaction` — see `removeCategory`. */
export async function clearWithin(scope: ClearScope): Promise<{ deleted: number; bookmarks: BookmarkFallout }> {
  const affected = await pagesInScope(scope);
  const none: BookmarkFallout = { moved: [], kept: [] };

  /*
   * Lines read are reading too, and a clear that looked only at `reviews`
   * found nothing to do for someone who had read nothing *but* lines — the
   * button did nothing and said so. Their credits are in scope exactly as
   * their pages would be, and a clear of everything, every round, takes the
   * days of lines with it.
   */
  const credits = (
    await db
      .select()
      .from(pageCredit)
      .where(
        and(
          ...[
            scope.categoryId == null ? undefined : eq(pageCredit.categoryId, scope.categoryId),
            scope.pages == null ? undefined : inArray(pageCredit.page, [...scope.pages]),
          ].filter((c) => c !== undefined),
        ),
      )
  );
  const wholeClear = scope.pages == null && (scope.rounds ?? 'all') === 'all';
  const [anyLineDay] = wholeClear
    ? await db
        .select({ id: lineDays.categoryId })
        .from(lineDays)
        .where(scope.categoryId == null ? undefined : eq(lineDays.categoryId, scope.categoryId))
        .limit(1)
    : [];
  if (!affected.length && !credits.length && !anyLineDay) return { deleted: 0, bookmarks: none };

  // Both collected before the delete, since afterwards they are exactly the
  // rows that no longer exist.
  const touched = [...new Set([...(await categoriesInScope(scope)), ...credits.map((c) => c.categoryId)])];
  /** Pages whose lines put a bookmark mid-page; clearing the lines strands it. */
  const linePlaces = new Map<number, Set<number>>();
  for (const c of credits) {
    const set = linePlaces.get(c.categoryId) ?? new Set<number>();
    set.add(c.page);
    linePlaces.set(c.categoryId, set);
  }

  let deleted = 0;
  const round = await roundClause(scope);
  for (const where of scopeBatches(scope, round)) {
    const before = await db.select({ n: sql<number>`count(*)` }).from(reviews).where(where);
    await db.delete(reviews).where(where);
    deleted += before[0]?.n ?? 0;
  }
  /*
   * The lines go before the bookmarks are looked at, so a place that stood on
   * them is seen for what it now is — a place with nothing read under it.
   */
  await clearCredits({
    categoryId: scope.categoryId ?? undefined,
    pages: scope.pages ?? undefined,
  });
  if (wholeClear) {
    await clearLineDays({ categoryId: scope.categoryId ?? undefined });
  } else {
    // Days of lines are not kept per page, so a narrower clear takes back
    // what the cleared pages themselves stood at on the day they were last
    // worked. Lines from earlier days on those pages stay counted as days read.
    for (const c of credits) if (c.day && c.dayLines > 0) await addLineDay(c.categoryId, c.day as DayStr, -c.dayLines);
  }
  /*
   * Slips go with a clear of every round, scoped as it was. A clear of this
   * round only leaves them: they say the page is hard, which one round of
   * reading coming off does not change — and since 2026-10-09 they can be
   * taken back on their own, from Tracking's Mistakes list.
   */
  if ((scope.rounds ?? 'all') === 'all') {
    const own = scope.categoryId == null ? undefined : eq(slips.categoryId, scope.categoryId);
    if (scope.pages == null) await (own ? db.delete(slips).where(own) : db.delete(slips));
    else {
      for (const batch of chunk([...new Set(scope.pages)])) {
        await db.delete(slips).where(and(...[own, inArray(slips.page, batch)].filter((c) => c !== undefined)));
      }
    }
  }
  const bookmarks = await rollBackStrandedBookmarks(touched, linePlaces);
  await restartEmptiedTargets(touched);
  if (affected.length) await recomputePages(affected);
  /*
   * Pages part-read went with the reading they belong to, above.
   *
   * A credit is lines of a page that is not logged yet — so it survives every
   * delete of `reviews`. Left behind, a page cleared today would come back
   * fourteen-fifteenths finished, and the next sitting would log it whole.
   * Scoped exactly as the clear was.
   */
  return { deleted, bookmarks };
}
