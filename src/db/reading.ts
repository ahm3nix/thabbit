import { and, desc, eq, gt, gte, inArray, sql } from 'drizzle-orm';

import { advancesBookmark, normalizeRange, type BookmarkState } from '@/lib/bookmark';
import { chunk } from '@/lib/chunk';
import { earnsByLine } from '@/lib/credit';
import { pagesToMoveEarlier } from '@/lib/earlier';
import { type DayStr } from '@/lib/dates';
import { ratingOrDefault } from '@/lib/srs';
import { stampFor } from '@/lib/lastRead';
import { endOfPage } from '@/lib/reading';
import { today } from '@/state/devClock';
import { useFeaturePrefs } from '@/state/featurePrefs';

import { db, transaction } from './client';
import { addLineDay, earnPageShare, hasCredit, settleCredits } from './credit';
import { advancePageState, recomputePages } from './schedule';
import { categories, pageCredit, pageState, reviews, type PageCredit } from './schema';

export type RecordReadInput = {
  categoryId: number;
  /**
   * Read on some earlier day and only written down now — the log sheet's
   * "before today". Never set by the reader. See `reviews.earlier`.
   */
  earlier?: boolean;
  /** Pages the user actually had on screen — never a swept range. */
  pages: number[];
  /**
   * Everything on screen beside it, when the reader is showing a spread.
   *
   * Only `recordDwell` reads it, and only to tell a page *turned over* from a
   * page simply lying open on the other half of the same sheet. See the note
   * there on turning over being finishing.
   */
  onScreen?: readonly number[];
  /**
   * Pages whose part-credit was **counted** rather than assumed — the pages a
   * self-tasmee' uncovered a few lines of and then left.
   *
   * Turning over settles a part-read page (see `recordDwell`) because a share
   * of a page is a guess and moving on is better evidence than the guess. A
   * recitation is not a guess: the app moved the cover and knows it stopped at
   * line eight. So a page named here keeps the eight lines it has, and turning
   * over does not round them up to the whole page.
   *
   * The reader holds this for the session it happened in — see `recited` there.
   */
  measured?: readonly number[];
  /**
   * Lines are recorded only as they are revealed.
   *
   * Set by the reader whenever self-tasmee' is available. Under a page a day the
   * dwell then records nothing at all — no day's share, no page settled by
   * turning over — and the lines come from `recordLinesRecited` as the cover
   * comes down. Asked for on device: *"when i have made goal by lines than it
   * dont do auto log page but by revealing the lines ... than it log by lines"*.
   * Without tasmee' there is no way to reveal a line, so the rate rule stands.
   */
  revealOnly?: boolean;
  date?: DayStr;
  /** Local ISO instant; injectable so tests aren't at the mercy of the clock. */
  at?: string;
};

/**
 * Records pages the user has just read, from the reader itself.
 *
 * This is what auto-sync writes, and it differs from `moveBookmark` in the one
 * way that matters: it records **only the pages that were on screen**, never the
 * stretch between two bookmarks. The wall becomes a record of what was read
 * rather than what was inferred from where reading stopped.
 *
 * Two things it deliberately does not do:
 *
 *  - **It does not stack rows.** A page already logged to this category today,
 *    *this round*, is skipped. Re-reading a page is not more pages read, and
 *    every count in the app is a distinct-page count anyway — a second row would
 *    only inflate the day's total. Starting the next round lifts the bar: from
 *    there the same page is a second reading rather than a duplicate.
 *  - **It does not overwrite a bookmark on the same page.** If the user has
 *    already told the app which ayah they stopped on, sitting on that page again
 *    must not silently replace their answer with this function's guess.
 *  - **It never moves a bookmark backwards over reading already done.** See
 *    `advancesBookmark`. Reading an earlier page again is revision: it is
 *    logged, it counts, and it updates when you last read — but it does not
 *    rewrite how far through you are. An earlier page this round has never
 *    logged is not revision, and does move it.
 */
/**
 * Everything needed to take one `recordPageRead` back, with nothing inferred.
 *
 * The ids are the rows *this call* inserted, so an undo can never reach a row it
 * did not create; `before` is the bookmark as it stood beforehand, so restoring
 * it returns a hand-typed ayah verbatim rather than recomputing a guess.
 */
export type ReadReceipt = {
  categoryId: number;
  reviewIds: number[];
  /** Pages those ids cover, for rebuilding `page_state` after an undo. */
  pages: number[];
  /** The page this call wrote to the bookmark, to check it still stands. */
  landed: number;
  /** False when the bookmark was left where it was — see `advancesBookmark`. */
  movedBookmark: boolean;
  before: BookmarkState;
  /**
   * The lines those pages stood at before they were logged whole, so an undo
   * puts them back rather than leaving a page that was fourteen lines in at
   * nothing. Optional: older receipts in flight carry none.
   */
  credits?: PageCredit[];
  /** The day the pages were logged, which is the day `settleCredits` took lines off. */
  loggedOn?: DayStr;
};

export type RecordedPages = Awaited<ReturnType<typeof recordPageRead>>;

export type DwellResult =
  | ({ kind: 'page' } & RecordedPages)
  /** Part of the page earned. Nothing logged, nothing to undo. */
  | { kind: 'part'; page: number; earned: number; added: number }
  /** A lines target that records only what is revealed: the dwell left it alone. */
  | { kind: 'reveal'; page: number };

/**
 * What a sitting on a page is worth — **the reader's only way in.**
 *
 * For everyone whose target is a page a day or more, and for everyone who has
 * named no target at all, this is `recordPageRead` and nothing else: the page
 * was on screen long enough, so it was read.
 *
 * Under a page a day it is not. Someone holding a page for a week at three
 * lines a day had the whole of it logged on the first evening — marked read
 * what they had not reached, and moved their place past it. So a sitting earns
 * **the day's share**, the page is logged when the shares add up to a whole
 * one, and until then the bookmark stays where it is, which is what makes the
 * reader reopen on the page still being worked. See `src/lib/credit.ts`.
 *
 * **Turning over is finishing.** A small target must not mean that someone who
 * reads ten pages in a sitting has nine of them recorded a week late: sitting
 * long enough with the page *after* one that is part-read is the plainest
 * evidence there is that the earlier one is done, so it is logged whole and its
 * credit dropped. What that leaves is the honest pair of readings — stay on the
 * page and it takes as many days as the target says; move on and it is a page
 * you have read.
 */
export async function recordDwell(input: RecordReadInput): Promise<DwellResult> {
  const [row] = await db
    .select({ dailyGoal: categories.dailyGoal })
    .from(categories)
    .where(eq(categories.id, input.categoryId))
    .limit(1);

  /*
   * Already logged this round: opening it again logs nothing, whichever day it
   * is. It used to be skipped only on the same day, so a page read or revealed
   * yesterday was logged a second time by being looked at today (his report,
   * 2026-12-22). A page whose revision has come due is the exception, and the
   * log sheet can still name any page. See `needsLogging`.
   */
  const fresh: number[] = [];
  for (const p of input.pages) {
    if (await needsLogging(input.categoryId, p, input.date ?? today())) fresh.push(p);
  }
  if (input.pages.length && !fresh.length) {
    return { kind: 'page', logged: [], skipped: [...input.pages], receipt: null };
  }
  input = { ...input, pages: fresh };

  const target = row?.dailyGoal ?? 0;
  // One page, because a share is of one page. The reader sends them one at a
  // time; anything else belongs to the rule where a list is meaningful.
  const page = input.pages.length === 1 ? input.pages[0] : null;
  if (!earnsByLine(target) || page === null) {
    return { kind: 'page', ...(await recordPageRead(input)) };
  }
  if (input.revealOnly) return { kind: 'reveal', page };

  /*
   * A page this round has already logged whole is being read again, and reading
   * a page again is revision — logged the way any target logs it. A day's share
   * written on it instead counted it twice, once as the page and again as its
   * lines, which is the double count that had Tracking pages ahead of the
   * truth. Reported on device, 2026-09-30, through the reveal; this is the same
   * hole on the path without it.
   */
  const [category] = await db
    .select({ roundFrom: categories.roundFrom })
    .from(categories)
    .where(eq(categories.id, input.categoryId))
    .limit(1);
  const [logged] = await db
    .select({ id: reviews.id })
    .from(reviews)
    .where(
      and(
        eq(reviews.categoryId, input.categoryId),
        eq(reviews.page, page),
        gt(reviews.id, category?.roundFrom ?? 0),
      ),
    )
    .limit(1);
  if (logged) return { kind: 'page', ...(await recordPageRead(input)) };

  const date = input.date ?? today();

  /*
   * The page before this one, if it was left part-read. Settled before this
   * page earns anything, so the bookmark passes through it in reading order.
   *
   * Only the page immediately before: jumping from 42 to 200 says nothing about
   * 42, and the index and the range buttons both jump.
   */
  const left = page - 1;
  // Not the other leaf of the same spread: two pages lying open together were
  // arrived at together, and neither says anything about the other.
  // Nor a page whose lines were counted one by one: see `measured`.
  const turnedOver =
    left >= 1 &&
    !(input.onScreen ?? []).includes(left) &&
    !(input.measured ?? []).includes(left);
  let settled: RecordedPages | null = null;
  if (turnedOver && (await hasCredit(input.categoryId, left))) {
    settled = await recordPageRead({ ...input, pages: [left] });
  }

  const earning = await earnPageShare({ categoryId: input.categoryId, page, target, date });
  if (earning.complete) return { kind: 'page', ...(await recordPageRead(input)) };
  // The page just settled is the thing that was actually recorded, and the only
  // one of the two that can be undone, so the reader hears about that one.
  if (settled) return { kind: 'page', ...settled };
  return { kind: 'part', page, earned: earning.earned, added: earning.added };
}

export async function recordPageRead(
  input: RecordReadInput,
): Promise<{ logged: number[]; skipped: number[]; receipt: ReadReceipt | null }> {
  const pages = [...new Set(input.pages)].sort((a, b) => a - b);
  if (!pages.length) return { logged: [], skipped: [], receipt: null };

  const date = input.date ?? today();

  /*
   * Looked up and written as one save. The look used to come first, outside it,
   * so one page asked for twice at the same moment (the reader's timer and a
   * tap) found nothing logged both times and was logged twice.
   */
  const saved = await transaction(async () => {
    const [category] = await db
      .select()
      .from(categories)
      .where(eq(categories.id, input.categoryId))
      .limit(1);
    // Deleted while the reader sat open. Recording into it would put pages
    // somewhere the user can no longer see, so drop them quietly — this runs on a
    // timer, with nothing to report to.
    if (!category) return null;

    /*
      Pages this category already has for today — **in this round**.

      The round is what was missing. A page logged this morning is a duplicate of
      a page read this afternoon only while both belong to the same time through
      the range; once the user has started the next round it is the same page read
      again, which is the whole of what a round is. Without `roundFrom` here,
      finishing a range and starting again on the same day recorded nothing at
      all: every page was skipped as "already today", so the new round's bar
      stayed empty and the app looked broken until midnight. That is the bug he
      hit — *"when i finish the range & i go straight over all again ... it dont
      get logged"*.
    */
    const already = await db
      .selectDistinct({ page: reviews.page })
      .from(reviews)
      .where(
        and(
          eq(reviews.categoryId, category.id),
          eq(reviews.date, date),
          gt(reviews.id, category.roundFrom),
          inArray(reviews.page, pages),
          // A page written down this morning as read *before today* is not a
          // duplicate of reading it now: the second is today's work, and skipping
          // it would leave the day short of a page that was really read.
          eq(reviews.earlier, input.earlier ?? false),
        ),
      );
    const seen = new Set(already.map((r) => r.page));
    const fresh = pages.filter((p) => !seen.has(p));
    const skipped = pages.filter((p) => seen.has(p));

    // The furthest page recorded by this call. The reader now sends one page at a
    // time — a spread's two leaves arrive as two calls, in the order they are read
    // — so this is usually just `pages[0]`.
    const landed = pages[pages.length - 1];
    // Forwards only. See `advancesBookmark`: sitting on a page behind where you
    // have got to is revision, and revision does not un-read the pages after it.
    /*
     * Or the page the bookmark already stands inside, when that place was set by
     * lines read on it. Revealed lines — or a day's share under a lines target —
     * leave the bookmark mid-page, which is what makes the reader reopen there;
     * finishing the page has to carry it to the page's end, or the reader goes on
     * reopening a page that is done. A mid-page ayah typed by hand has no credit
     * behind it, and stays exactly as typed.
     */
    const standing = fresh.length
      ? await db
          .select()
          .from(pageCredit)
          .where(and(eq(pageCredit.categoryId, category.id), inArray(pageCredit.page, fresh)))
      : [];
    const finishesLines =
      landed === category.bookmarkPage && fresh.includes(landed) && standing.some((r) => r.page === landed);
    const bookmarkMoved =
      advancesBookmark(category.bookmarkPage, landed, !(await loggedThisRound(category, landed))) || finishesLines;
    const end = bookmarkMoved ? endOfPage(landed) : null;

    // Nothing new logged and nowhere new reached: this call has nothing to say, so
    // it must not touch the row at all — least of all `lastReadAt`, which orders
    // Today's cards.
    if (!fresh.length && !bookmarkMoved) return { category, fresh, skipped, receipt: null };

    const before: BookmarkState = {
      bookmarkPage: category.bookmarkPage,
      bookmarkSurah: category.bookmarkSurah,
      bookmarkAyah: category.bookmarkAyah,
      lastReadAt: category.lastReadAt,
    };

    let inserted: { id: number; page: number }[] = [];
    if (fresh.length) {
      inserted = await db
        .insert(reviews)
        .values(
          fresh.map((page) => ({
            page,
            categoryId: category.id,
            vision: category.vision,
            // Auto-sync never asks how it went, so there is no rating to
            // store — and since migration 0011 the column can say so. A null
            // here is what lets the history screen show a verdict only where
            // one was given, and what lets the app offer to rate a page it has
            // not been told about. The schedule reads it as 3; see
            // `ratingOrDefault`.
            rating: null,
            date,
            earlier: input.earlier ?? false,
          })),
        )
        // Keyed by page rather than zipped by position: SQLite makes no promise
        // that RETURNING comes back in the order the values went in.
        .returning({ id: reviews.id, page: reviews.page });
    }

    await db
      .update(categories)
      .set({
        // Always: the user read something just now, whether or not it advanced
        // them, and Today's "when" is the answer to a different question.
        // Not always now — see `stampFor`: a page logged as yesterday's must
        // not make Today's card say it was read this morning.
        lastReadAt: stampFor({
          date,
          today: today(),
          existing: category.lastReadAt,
          now: input.at ?? new Date().toISOString(),
          earlier: input.earlier,
        }),
        // Only when this call actually got further through the mushaf. The ayah
        // rides along with the page for the same reason it always has: the two
        // must never disagree, and a hand-typed ayah is only ever replaced by a
        // page move that supersedes it.
        ...(bookmarkMoved
          ? {
              bookmarkPage: landed,
              ...(end ? { bookmarkSurah: end.surah, bookmarkAyah: end.ayah } : {}),
            }
          : {}),
      })
      .where(eq(categories.id, category.id));

    // A page logged whole is no longer part-read: its lines become the page, so
    // Tracking never counts the same reading as both.
    if (fresh.length) await settleCredits({ categoryId: category.id, pages: fresh, date });

    const byPage = new Map(inserted.map((r) => [r.page, r.id]));
    const reviewIds = fresh.map((p) => byPage.get(p)).filter((id): id is number => id !== undefined);

    const receipt: ReadReceipt = {
      categoryId: category.id,
      reviewIds,
      pages: fresh,
      landed,
      movedBookmark: bookmarkMoved,
      before,
      credits: standing,
      loggedOn: date,
    };
    return { category, fresh, skipped, receipt };
  });
  if (!saved) return { logged: [], skipped: [], receipt: null };
  const { category, fresh, skipped } = saved;

  /*
   * The page's schedule moves on — the write this function went years without.
   *
   * Outside the transaction above deliberately. `page_state` is a *cache*: it
   * is rebuilt from `reviews` by `recomputeAllPageState` whenever it drifts, so
   * a crash between the insert and this leaves a stale half-life rather than a
   * lost reading, and that is the right way round. Inside, it would put two
   * extra statements per page in the path every logged page takes.
   */
  if (fresh.length) {
    await advancePageState({
      pages: fresh,
      vision: category.vision,
      // Unjudged, exactly as the row was written. `advancePageState` takes a
      // definite rating because the schedule needs one; `ratingOrDefault` is
      // where the two meet.
      rating: ratingOrDefault(null),
      date,
      countsTowardStrength: category.countsTowardStrength,
    });
  }

  return { logged: fresh, skipped, receipt: saved.receipt };
}

/**
 * Logs a stretch of pages the user names by hand — "I read 30 to 35".
 *
 * For reading done away from the app, anywhere in a range, including a gap
 * behind the bookmark. The log sheet's other two answers only ever say "where
 * did you stop", which moves the bookmark and can only fill in the pages
 * leading up to it; a stretch in the middle had no way in. Reported: *"if I
 * have read the range in between some pages how can I add logged pages
 * manually"*.
 *
 * Every page is named by the user, so this goes through `recordPageRead` like a
 * page read on screen: today's duplicates are skipped, part-credit is settled,
 * and the bookmark moves **forwards only** — filling a gap behind it must not
 * drag the reader back to the gap.
 */
export async function logPageSpan(input: {
  categoryId: number;
  from: number;
  to: number;
  date?: DayStr;
  earlier?: boolean;
}): Promise<{ pagesLogged: number }> {
  const { from, to } = normalizeRange(input.from, input.to);
  const pages = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const { logged } = await recordPageRead({
    categoryId: input.categoryId,
    pages,
    date: input.date,
    earlier: input.earlier,
  });
  return { pagesLogged: logged.length };
}

/**
 * Takes one `recordPageRead` back.
 *
 * Scoped to the ids that call inserted, so it cannot touch anything the user
 * logged some other way. The bookmark is only restored if the one this call
 * wrote is still standing — if a later dwell has already moved it on, the rows
 * go and the newer bookmark stays, which is what the user is looking at.
 */
export async function undoPageRead(receipt: ReadReceipt): Promise<{ removed: number }> {
  // One unit: the rows, the bookmark that followed them, and the schedule those
  // rows fed. Half an undo is a worse record than no undo — the user has already
  // been told, in the pill, that it was taken back.
  return transaction(async () => {
    if (receipt.reviewIds.length) {
      await db.delete(reviews).where(inArray(reviews.id, receipt.reviewIds));
    }

    // Only a bookmark this call actually moved is put back. A call that left it
    // alone has nothing to restore, and restoring `before` anyway would roll back
    // `lastReadAt` for reading that still happened.
    if (receipt.movedBookmark) {
      const [category] = await db
        .select()
        .from(categories)
        .where(eq(categories.id, receipt.categoryId))
        .limit(1);
      if (category && category.bookmarkPage === receipt.landed) {
        await db.update(categories).set(receipt.before).where(eq(categories.id, receipt.categoryId));
      }
    }

    if (receipt.pages.length) await recomputePages(receipt.pages);
    // The lines come back, and so does the day's count of them that logging the
    // page took off. See `settleCredits`.
    for (const credit of receipt.credits ?? []) {
      await db.insert(pageCredit).values(credit).onConflictDoNothing();
      // Only a day's lines that logging took off: those of the day it was logged.
      if (credit.day && credit.day === receipt.loggedOn && credit.dayLines > 0) {
        await addLineDay(credit.categoryId, credit.day as DayStr, credit.dayLines);
      }
    }
    return { removed: receipt.reviewIds.length };
  });
}

/**
 * Days in the last fortnight with pages logged as that day's reading, this
 * round, newest first — what the "read on another day?" sheet offers.
 *
 * Not just today: the sheet began as a today-only tool, which meant pages typed
 * in one afternoon could only be corrected that same afternoon. After midnight
 * the link was gone and the day went on setting the pace for a fortnight.
 */
export async function loggedDays(
  categoryId: number,
  from: DayStr,
): Promise<{ date: DayStr; pages: number }[]> {
  const [category] = await db.select().from(categories).where(eq(categories.id, categoryId)).limit(1);
  if (!category) return [];
  const rows = await db
    .select({ date: reviews.date, pages: sql<number>`count(distinct ${reviews.page})` })
    .from(reviews)
    .where(
      and(
        eq(reviews.categoryId, categoryId),
        gte(reviews.date, from),
        gt(reviews.id, category.roundFrom),
        eq(reviews.earlier, false),
      ),
    )
    .groupBy(reviews.date)
    .orderBy(desc(reviews.date));
  return rows.map((r) => ({ date: r.date as DayStr, pages: Number(r.pages) }));
}

/**
 * Keeps `keep` of a day's pages as that day's reading and marks the rest as
 * read before it — every row of each moved page that day, so a page logged
 * twice moves whole.
 *
 * For pages written down on a day they were not read: a month typed in on one
 * afternoon is otherwise a day of 148 pages, and the plan card goes on calling
 * the reader 108 pages ahead. Nothing is deleted and the bar does not move;
 * only the day's count, the pace and the target stop seeing those pages. Which
 * pages go is `pagesToMoveEarlier`. See `reviews.earlier`.
 */
export async function moveDayToEarlier(input: { categoryId: number; date: DayStr; keep: number }): Promise<number> {
  return transaction(async () => {
    const [category] = await db.select().from(categories).where(eq(categories.id, input.categoryId)).limit(1);
    if (!category) return 0;
    const sameDay = and(
      eq(reviews.categoryId, input.categoryId),
      eq(reviews.date, input.date),
      gt(reviews.id, category.roundFrom),
      eq(reviews.earlier, false),
    );
    const pages = await db
      .select({
        page: reviews.page,
        timed: sql<number>`max(${reviews.seconds} is not null)`,
        firstId: sql<number>`min(${reviews.id})`,
      })
      .from(reviews)
      .where(sameDay)
      .groupBy(reviews.page);
    const moving = pagesToMoveEarlier(
      pages.map((r) => ({ page: r.page, timed: Number(r.timed) === 1, firstId: Number(r.firstId) })),
      input.keep,
    );
    for (const batch of chunk(moving)) {
      await db.update(reviews).set({ earlier: true }).where(and(sameDay, inArray(reviews.page, batch)));
    }
    return moving.length;
  });
}

/**
 * Whether reading `page` now is something to write down.
 *
 * Yes when this round has not logged it — pages marked "read before" do not
 * count, since reading one now is today's work — or when Page strength is on
 * and the page has fallen due for revision, since reading it again is exactly
 * what the due list asked for. Never twice in one day.
 */
export async function needsLogging(categoryId: number, page: number, date: DayStr): Promise<boolean> {
  const [category] = await db.select().from(categories).where(eq(categories.id, categoryId)).limit(1);
  if (!category) return true;
  const [last] = await db
    .select({ date: reviews.date })
    .from(reviews)
    .where(
      and(
        eq(reviews.categoryId, categoryId),
        eq(reviews.page, page),
        gt(reviews.id, category.roundFrom),
        eq(reviews.earlier, false),
      ),
    )
    .orderBy(desc(reviews.date))
    .limit(1);
  if (!last) return true;
  if (last.date >= date || !useFeaturePrefs.getState().features.strength) return false;
  const [state] = await db
    .select({ due: pageState.dueDate })
    .from(pageState)
    .where(and(eq(pageState.page, page), eq(pageState.vision, category.vision)))
    .limit(1);
  return !!state?.due && state.due <= date;
}

/**
 * Whether the category already has the page in its current round, on any day —
 * the difference between revision and new ground. See `advancesBookmark`.
 */
export async function loggedThisRound(category: { id: number; roundFrom: number }, page: number): Promise<boolean> {
  const [row] = await db
    .select({ id: reviews.id })
    .from(reviews)
    .where(and(eq(reviews.categoryId, category.id), eq(reviews.page, page), gt(reviews.id, category.roundFrom)))
    .limit(1);
  return !!row;
}
