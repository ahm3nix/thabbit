import { and, eq, gt, gte, inArray, isNull, lte } from 'drizzle-orm';

import { revealAdvancesBookmark } from '@/lib/bookmark';
import { earnShare, linesOf, measuredShare, type Credit, type Earning } from '@/lib/credit';
import { spansOf } from '@/lib/range';
import { LINES_PER_PAGE, roundTarget } from '@/lib/target';
import { type DayStr } from '@/lib/dates';
import { ayahThroughLine } from '@/mushaf/ayahAt';

import { db, transaction } from './client';
import { categories, categoryRanges, lineDays, pageCredit, reviews } from './schema';

/**
 * Pages part-read — the table behind a target of **less than a page**.
 *
 * A leaf on purpose: nothing here imports anything that records a page, because
 * `src/db/reading.ts` is the one place that does and it imports this. See
 * `src/lib/credit.ts` for the rule these rows hold, and `recordDwell` for the
 * decision about which rule a sitting falls under.
 */

/** Every page part-read, for the live queries that draw them. Small table. */
export const creditsQuery = db.select().from(pageCredit);

/**
 * Earns one sitting's share of a page, and says where that leaves it.
 *
 * Writes nothing when today's share was already earned on this page: the row
 * would come back identical, and every live query watching this table would
 * re-run for it. The caller logs the page when `complete` comes back true — the
 * row is already gone by then, which is what stops a page being both part-read
 * and read.
 */
export async function earnPageShare({
  categoryId,
  page,
  target,
  date,
}: {
  categoryId: number;
  page: number;
  target: number;
  date: DayStr;
}): Promise<Earning> {
  return transaction(async () => {
    /*
     * Every page this category is part-way through, not just this one.
     *
     * **A day buys one share for the category, not one per page.** The target
     * is three lines a day; flicking through ten pages is not thirty lines, and
     * letting each page take its own share would let a minute of turning over
     * pay a week of targets. So a day that has already earned somewhere else
     * leaves this page where it was — the reader says as much in its pill.
     */
    const rows = await db
      .select()
      .from(pageCredit)
      .where(eq(pageCredit.categoryId, categoryId));

    const row = rows.find((r) => r.page === page);
    const credit: Credit | null = row ? { earned: row.earned, day: row.day as DayStr | null } : null;
    const spentElsewhere = rows.some((r) => r.page !== page && r.day === date);
    if (spentElsewhere) return { earned: credit?.earned ?? 0, added: 0, complete: false };

    const next = earnShare(credit, target, date);
    if (next.added === 0 && !next.complete) return next;

    if (next.complete) {
      await db
        .delete(pageCredit)
        .where(and(eq(pageCredit.categoryId, categoryId), eq(pageCredit.page, page)));
    } else {
      await db
        .insert(pageCredit)
        .values({ categoryId, page, earned: next.earned, day: date, dayLines: next.added })
        .onConflictDoUpdate({
          target: [pageCredit.categoryId, pageCredit.page],
          set: { earned: next.earned, day: date, dayLines: next.added },
        });
      await addLineDay(categoryId, date, next.added);
      await moveBookmarkToLines(categoryId, page, linesOf(next.earned));
    }
    return next;
  });
}

/**
 * Records the lines a recitation actually uncovered.
 *
 * Three things separate this from `earnPageShare`, and all three follow from
 * the same fact — **these lines were counted, not assumed**:
 *
 *  - **It is not a rate.** The share above is what a *day* is worth; this is
 *    what was *read*. Eight lines revealed is eight lines, whatever the target
 *    says a day should be.
 *  - **A day may earn more than once.** Reciting page 5 in the morning and page
 *    6 after 'asr is two pages part-recited, not one share to be argued over.
 *    The rule that stops a minute of page-turning paying a week of targets is
 *    about pages nobody looked at; it has no business here.
 *  - **It never goes down.** A cover put back up is a line already seen — see
 *    `hideLast` — and a credit that shrank would let a mis-tap undo real work.
 *    So the stored figure is the high-water mark of the recitation.
 *
 * **For every target.** A page logged whole (the dwell, the done sheet, logging
 * by hand) drops the lines standing on it — see `recordPageRead` — so a row is
 * always settled by the page it belongs to.
 *
 * **Not on a page already logged this round.** Revealing lines on a page that is
 * already on the wall is revision of it, not more of the range read. Writing a
 * credit there counted the page twice — once as the page, again as its lines —
 * and that is how Tracking came to say *"46 pages 6 lines"* and *"6 pages
 * ahead"* to someone who had not read forty. Reported on device, 2026-09-30.
 *
 * **It moves the bookmark.** See `revealAdvancesBookmark`: the ayah the cover
 * stopped in becomes the category's place, so the reader reopens there.
 *
 * Null means nothing was written: no line yet, the category is gone, or the
 * page was already logged this round.
 */
export async function recordLinesRecited({
  categoryId,
  page,
  lines,
  date,
  at,
}: {
  categoryId: number;
  page: number;
  lines: number;
  date: DayStr;
  /** Local ISO instant; injectable so tests aren't at the mercy of the clock. */
  at?: string;
}): Promise<{ earned: number } | null> {
  const share = measuredShare(lines);
  if (share <= 0) return null;

  return transaction(async () => {
    const [category] = await db
      .select()
      .from(categories)
      .where(eq(categories.id, categoryId))
      .limit(1);
    if (!category) return null;

    const [logged] = await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(
        and(
          eq(reviews.categoryId, categoryId),
          eq(reviews.page, page),
          gt(reviews.id, category.roundFrom),
        ),
      )
      .limit(1);
    if (logged) return null;

    /*
     * Where the reveal got to, before the credit's own early return: a page
     * whose lines were counted before reveals moved the bookmark still has to
     * be able to move it the next time it is recited.
     */
    await moveBookmarkToLines(categoryId, page, lines, at);

    const [row] = await db
      .select()
      .from(pageCredit)
      .where(and(eq(pageCredit.categoryId, categoryId), eq(pageCredit.page, page)))
      .limit(1);

    const before = row?.earned ?? 0;
    const earned = Math.max(before, share);
    const added = roundTarget(earned - before);
    // Nothing new to say: the page already stands at or above what this
    // recitation reached, and rewriting the row would re-run every live query
    // watching the table for no change at all.
    if (row && added === 0 && row.day === date) return { earned };

    // What today put on this page: added to, if today already had a share here,
    // and started afresh if the row was last worked on an earlier day.
    const dayLines = row?.day === date ? roundTarget(row.dayLines + added) : added;

    await db
      .insert(pageCredit)
      .values({ categoryId, page, earned, day: date, dayLines })
      .onConflictDoUpdate({
        target: [pageCredit.categoryId, pageCredit.page],
        // The day is stamped even when the figure did not move, so the dwell
        // does not come along afterwards and add today's share on top of lines
        // that were counted.
        set: { earned, day: date, dayLines },
      });
    await addLineDay(categoryId, date, added);
    return { earned };
  });
}

/**
 * Moves a category's place to the ayah `lines` lines into `page`, if that is
 * further on. See `revealAdvancesBookmark` for the rule, and `ayahThroughLine`
 * for the ayah.
 *
 * Both ways lines are read come through here: the reveal, which counts them,
 * and the day's share under a target of less than a page, which assumes them.
 * The second used to leave the bookmark alone until the page was whole, so
 * Today said "Not started" all week to someone reading every day.
 */
async function moveBookmarkToLines(categoryId: number, page: number, lines: number, at?: string): Promise<boolean> {
  const reached = ayahThroughLine(page, Math.min(lines, LINES_PER_PAGE));
  if (!reached) return false;
  const [category] = await db.select().from(categories).where(eq(categories.id, categoryId)).limit(1);
  if (!category) return false;
  const ranges = await db.select().from(categoryRanges).where(eq(categoryRanges.categoryId, categoryId));
  // A page this round has not logged is new ground, and moves the place even
  // when it lies behind it — see `advancesBookmark`. The same question as
  // `loggedThisRound` in reading.ts, asked here because this file is a leaf.
  const [logged] = await db
    .select({ id: reviews.id })
    .from(reviews)
    .where(and(eq(reviews.categoryId, categoryId), eq(reviews.page, page), gt(reviews.id, category.roundFrom)))
    .limit(1);
  if (!revealAdvancesBookmark(category, page, reached, spansOf(ranges), !logged)) return false;
  await db
    .update(categories)
    .set({
      bookmarkPage: page,
      bookmarkSurah: reached.surah,
      bookmarkAyah: reached.ayah,
      lastReadAt: at ?? new Date().toISOString(),
    })
    .where(eq(categories.id, categoryId));
  return true;
}

/**
 * Gives a place to any category that has lines read but no bookmark.
 *
 * Lines never moved the bookmark before 2026-09-30, so a category read only in
 * lines came through that build with no place at all: Today said "Not started"
 * over "14 of 15 lines read", and the reader opened at the top of the range
 * rather than where the lines were. Run at every launch, and a no-op once a
 * place exists — which the first line read on this build also sets.
 *
 * The most recently worked page wins, the furthest on breaking a tie: that is
 * where reading last stopped. A page already logged this round is not a place.
 */
export async function placeFromLines(): Promise<void> {
  const unplaced = await db
    .select({ id: categories.id, roundFrom: categories.roundFrom })
    .from(categories)
    .where(isNull(categories.bookmarkPage));
  for (const c of unplaced) {
    const rows = await db.select().from(pageCredit).where(eq(pageCredit.categoryId, c.id));
    const candidates = rows
      .filter((r) => r.day !== null && r.earned > 0)
      .sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '') || b.page - a.page);
    for (const r of candidates) {
      const [logged] = await db
        .select({ id: reviews.id })
        .from(reviews)
        .where(and(eq(reviews.categoryId, c.id), eq(reviews.page, r.page), gt(reviews.id, c.roundFrom)))
        .limit(1);
      if (logged) continue;
      if (await moveBookmarkToLines(c.id, r.page, linesOf(r.earned))) break;
    }
  }
}

/** Adds (or, negative, takes back) a day's lines. Never below nothing. */
export async function addLineDay(categoryId: number, date: DayStr, delta: number): Promise<void> {
  if (!delta) return;
  const [row] = await db
    .select({ lines: lineDays.lines })
    .from(lineDays)
    .where(and(eq(lineDays.categoryId, categoryId), eq(lineDays.date, date)))
    .limit(1);
  const lines = roundTarget(Math.max(0, (row?.lines ?? 0) + delta));
  if (!row && lines <= 0) return;
  await db
    .insert(lineDays)
    .values({ categoryId, date, lines })
    .onConflictDoUpdate({ target: [lineDays.categoryId, lineDays.date], set: { lines } });
}

/**
 * A part-read page has just been logged whole: its credit goes, and the lines
 * it earned **today** come off today's line count, because today now has the
 * page itself and counting both is the double count this file keeps having to
 * close. Lines from earlier days stay — those days were read.
 *
 * Every place that logs a page calls this rather than `clearCredits`, which is
 * for reading being *forgotten*.
 */
export async function settleCredits({
  categoryId,
  pages,
  date,
}: {
  categoryId: number;
  pages: readonly number[];
  date: DayStr;
}): Promise<void> {
  if (!pages.length) return;
  const rows = await db
    .select()
    .from(pageCredit)
    .where(and(eq(pageCredit.categoryId, categoryId), inArray(pageCredit.page, [...pages])));
  const today = rows.filter((r) => r.day === date).reduce((sum, r) => sum + r.dayLines, 0);
  if (today > 0) await addLineDay(categoryId, date, -today);
  await clearCredits({ categoryId, pages });
}

/** Every day with lines read, per category, for the streaks and the heatmap. */
export const lineDaysQuery = db.select().from(lineDays);

/**
 * Forgets days of lines — alongside `clearCredits`, where reading is being
 * forgotten rather than finished. `from`/`to` scope it to a stretch of days.
 */
export async function clearLineDays({
  categoryId,
  from,
  to,
}: { categoryId?: number; from?: DayStr; to?: DayStr } = {}): Promise<void> {
  const where = [
    categoryId === undefined ? undefined : eq(lineDays.categoryId, categoryId),
    from === undefined ? undefined : gte(lineDays.date, from),
    to === undefined ? undefined : lte(lineDays.date, to),
  ].filter((c) => c !== undefined);
  await (where.length ? db.delete(lineDays).where(and(...where)) : db.delete(lineDays));
}

/**
 * Whether this category has lines standing on this page.
 *
 * Asked about the page *before* the one now being read — see `recordDwell`,
 * where turning over is what settles the page left behind.
 */
export async function hasCredit(categoryId: number, page: number): Promise<boolean> {
  const [row] = await db
    .select({ page: pageCredit.page })
    .from(pageCredit)
    .where(and(eq(pageCredit.categoryId, categoryId), eq(pageCredit.page, page)))
    .limit(1);
  return row !== undefined;
}

/**
 * The lines a page already has, so a recitation begun on it picks up there.
 *
 * Whole lines: the credit is stored in pages, and a line is all the reveal can
 * move by. Zero for a page nothing has been revealed on.
 */
export async function linesOnPage(categoryId: number, page: number): Promise<number> {
  const [row] = await db
    .select({ earned: pageCredit.earned })
    .from(pageCredit)
    .where(and(eq(pageCredit.categoryId, categoryId), eq(pageCredit.page, page)))
    .limit(1);
  return row ? linesOf(row.earned) : 0;
}

/**
 * Forgets pages part-read.
 *
 * Called wherever the reading they belong to is being forgotten: the next round
 * (those lines were last round's), Clear logged data, and a category being
 * deleted. A credit that outlived any of those would hold a page a few lines
 * short of whole in a round where it was never opened.
 *
 * No argument means the lot, which is what a restore and a full clear want.
 */
export async function clearCredits({
  categoryId,
  pages,
}: { categoryId?: number; pages?: readonly number[] } = {}): Promise<void> {
  const where = [
    categoryId === undefined ? undefined : eq(pageCredit.categoryId, categoryId),
    pages === undefined ? undefined : inArray(pageCredit.page, [...pages]),
  ].filter((c) => c !== undefined);
  await (where.length ? db.delete(pageCredit).where(and(...where)) : db.delete(pageCredit));
}

/**
 * How much each category earned **today** without finishing a page, in pages.
 *
 * Measured, not assumed: each row says what today added to it (`dayLines`), and
 * a category's figure is the sum over its pages. Someone who revealed twenty
 * lines has read twenty lines whatever their target says a day is worth.
 *
 * One number outside the reader and Tracking that this table feeds: today's
 * reminder. Someone who has read their lines has done today's work, and a phone
 * that rings at eight to ask for them anyway is the reminder that gets switched
 * off — see `settledToday` in `reminderPlan.ts`.
 *
 * Pages that *completed* today are not here at all, because completing deletes
 * the row and writes a review, where they count as the whole pages they have
 * become.
 */
export async function earnedTodayByCategory(date: DayStr): Promise<Map<number, number>> {
  const rows = await db
    .select({ categoryId: pageCredit.categoryId, dayLines: pageCredit.dayLines })
    .from(pageCredit)
    .where(eq(pageCredit.day, date));

  const out = new Map<number, number>();
  for (const row of rows) {
    if (row.dayLines <= 0) continue;
    out.set(row.categoryId, roundTarget((out.get(row.categoryId) ?? 0) + row.dayLines));
  }
  return out;
}
