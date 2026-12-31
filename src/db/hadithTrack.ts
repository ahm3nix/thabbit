import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';

import { advances, categoriesCovering, readEffect, type HadithSpanLike, type Place } from '@/lib/hadithTrack';
import { today } from '@/state/devClock';

import { db, transaction } from './client';
import { hadithCategories, hadithReads, hadithSpans, type HadithCategory } from './schema';

/**
 * Hadith tracking's reads and writes — the rules are in `src/lib/hadithTrack.ts`.
 *
 * Every multi-statement write goes through `transaction()`, never
 * `db.transaction(async …)`, which commits before its callback runs (the trap
 * that once wiped his database — see `client.ts`).
 */

export const hadithCategoriesQuery = db
  .select()
  .from(hadithCategories)
  .orderBy(asc(hadithCategories.sortOrder), asc(hadithCategories.id));

/** Every category's spans in one query, for the same reason `allRangesQuery` is one. */
export const hadithSpansQuery = db
  .select()
  .from(hadithSpans)
  .orderBy(asc(hadithSpans.categoryId), asc(hadithSpans.sortOrder), asc(hadithSpans.id));

/** Every read, as the little a card needs: which, where, and the day. */
export const hadithReadsQuery = db
  .select({ categoryId: hadithReads.categoryId, book: hadithReads.book, ord: hadithReads.ord, date: hadithReads.date })
  .from(hadithReads);

export async function getHadithCategory(id: number): Promise<HadithCategory | undefined> {
  const [row] = await db.select().from(hadithCategories).where(eq(hadithCategories.id, id)).limit(1);
  return row;
}

export async function getHadithSpans(categoryId: number) {
  return db
    .select()
    .from(hadithSpans)
    .where(eq(hadithSpans.categoryId, categoryId))
    .orderBy(asc(hadithSpans.sortOrder), asc(hadithSpans.id));
}

/**
 * Saves a category and its spans, creating it when `id` is null, and hands
 * back its id.
 *
 * A changed daily target starts counting from today, as a Qur'an category's
 * does — otherwise raising it would announce a debt for days it was not asked.
 */
export async function saveHadithCategory(
  id: number | null,
  input: { name: string; dailyGoal: number; spans: readonly HadithSpanLike[] },
): Promise<number> {
  return transaction(async () => {
    let catId = id;
    if (catId == null) {
      const [row] = await db
        .select({ next: sql<number>`coalesce(max(${hadithCategories.sortOrder}), -1) + 1` })
        .from(hadithCategories);
      const [created] = await db
        .insert(hadithCategories)
        .values({
          name: input.name,
          dailyGoal: input.dailyGoal,
          dailyGoalFrom: input.dailyGoal > 0 ? today() : null,
          sortOrder: row?.next ?? 0,
        })
        .returning({ id: hadithCategories.id });
      catId = created.id;
    } else {
      const old = await getHadithCategory(catId);
      const goalChanged = (old?.dailyGoal ?? 0) !== input.dailyGoal;
      await db
        .update(hadithCategories)
        .set({
          name: input.name,
          dailyGoal: input.dailyGoal,
          ...(goalChanged ? { dailyGoalFrom: input.dailyGoal > 0 ? today() : null } : {}),
        })
        .where(eq(hadithCategories.id, catId));
      await db.delete(hadithSpans).where(eq(hadithSpans.categoryId, catId));
    }
    if (input.spans.length) {
      await db
        .insert(hadithSpans)
        .values(input.spans.map((s, i) => ({ categoryId: catId!, book: s.book, fromOrd: s.fromOrd, toOrd: s.toOrd, sortOrder: i })));
    }
    return catId;
  });
}

/** `PRAGMA foreign_keys` is off here, so the spans and reads go by hand. */
export async function removeHadithCategory(id: number) {
  await transaction(async () => {
    await db.delete(hadithReads).where(eq(hadithReads.categoryId, id));
    await db.delete(hadithSpans).where(eq(hadithSpans.categoryId, id));
    await db.delete(hadithCategories).where(eq(hadithCategories.id, id));
  });
}

/** Back to nothing read: the reads and the bookmark go, the target starts from today. */
export async function startHadithAgain(id: number) {
  await transaction(async () => {
    await db.delete(hadithReads).where(eq(hadithReads.categoryId, id));
    const [c] = await db.select().from(hadithCategories).where(eq(hadithCategories.id, id)).limit(1);
    await db
      .update(hadithCategories)
      .set({ bookmarkBook: null, bookmarkOrd: null, dailyGoalFrom: c && c.dailyGoal > 0 ? today() : null })
      .where(eq(hadithCategories.id, id));
  });
}

/** What one counted reading changed, so Undo can put it back exactly. */
export type HadithReceipt = {
  place: Place;
  /** The day it was counted on: the row Undo takes back, leaving earlier days' alone. */
  day: string;
  /** The categories it newly counted for today — not ones that had it already today. */
  counted: { id: number; name: string; bookmark: Place | null; lastReadAt: string | null }[];
};

/**
 * Counts a hadith read for every category whose spans hold it: a read row for
 * today where there is none yet, the bookmark moved if this is the first time it
 * was read and further on, and the last-read time stamped. Null when no category
 * covers it, or every one that does had it already today — there is then nothing
 * to say and nothing to undo.
 */
export async function recordHadithRead(place: Place): Promise<HadithReceipt | null> {
  return transaction(async () => {
    const spans = await db.select().from(hadithSpans).where(eq(hadithSpans.book, place.book));
    const ids = categoriesCovering(spans, place);
    if (!ids.length) return null;

    const already = await db
      .select({ categoryId: hadithReads.categoryId, date: hadithReads.date })
      .from(hadithReads)
      .where(and(inArray(hadithReads.categoryId, ids), eq(hadithReads.book, place.book), eq(hadithReads.ord, place.ord)));
    const day = today();
    const effectFor = (id: number) => readEffect(already.filter((r) => r.categoryId === id).map((r) => r.date), day);
    const fresh = ids.filter((id) => effectFor(id) !== 'already-today');
    if (!fresh.length) return null;

    const cats = await db.select().from(hadithCategories).where(inArray(hadithCategories.id, fresh));
    // Forward-only needs every span of the category, not just this book's.
    const allSpans = await db
      .select()
      .from(hadithSpans)
      .where(inArray(hadithSpans.categoryId, fresh))
      .orderBy(asc(hadithSpans.sortOrder), asc(hadithSpans.id));

    const now = new Date().toISOString();
    const counted: HadithReceipt['counted'] = [];
    for (const c of cats) {
      const bookmark = c.bookmarkBook != null && c.bookmarkOrd != null ? { book: c.bookmarkBook, ord: c.bookmarkOrd } : null;
      await db.insert(hadithReads).values({ categoryId: c.id, book: place.book, ord: place.ord, date: day }).onConflictDoNothing();
      // New ground moves the place; reading one again never does.
      const move =
        effectFor(c.id) === 'first' &&
        advances(
          allSpans.filter((s) => s.categoryId === c.id),
          bookmark,
          place,
          true,
        );
      await db
        .update(hadithCategories)
        .set({ lastReadAt: now, ...(move ? { bookmarkBook: place.book, bookmarkOrd: place.ord } : {}) })
        .where(eq(hadithCategories.id, c.id));
      counted.push({ id: c.id, name: c.name, bookmark, lastReadAt: c.lastReadAt });
    }
    return { place, day, counted };
  });
}

/** Takes one counted reading back: the rows it added, and each bookmark and stamp as they were. */
export async function undoHadithRead(receipt: HadithReceipt) {
  await transaction(async () => {
    for (const c of receipt.counted) {
      await db
        .delete(hadithReads)
        .where(
          and(
            eq(hadithReads.categoryId, c.id),
            eq(hadithReads.book, receipt.place.book),
            eq(hadithReads.ord, receipt.place.ord),
            eq(hadithReads.date, receipt.day),
          ),
        );
      // Put back only while nothing has moved the place on since: undoing an
      // older hadith must not take back the reading that came after it.
      const now = await getHadithCategory(c.id);
      const at = (p: Place | null) => now?.bookmarkBook === (p?.book ?? null) && now.bookmarkOrd === (p?.ord ?? null);
      if (!at(receipt.place) && !at(c.bookmark)) continue;
      await db
        .update(hadithCategories)
        .set({ bookmarkBook: c.bookmark?.book ?? null, bookmarkOrd: c.bookmark?.ord ?? null, lastReadAt: c.lastReadAt })
        .where(eq(hadithCategories.id, c.id));
    }
  });
}

/**
 * Marks one hadith read for one category, from its board — the hadith's own
 * screen counts by dwell for every covering category, this is the hand-written
 * answer for a single one ("I read it from the book"). Read today; the bookmark
 * follows, since a hadith not yet read is always new ground.
 */
export async function markHadithRead(categoryId: number, place: Place) {
  await transaction(async () => {
    const [c] = await db.select().from(hadithCategories).where(eq(hadithCategories.id, categoryId)).limit(1);
    if (!c) return;
    const inserted = await db
      .insert(hadithReads)
      .values({ categoryId, book: place.book, ord: place.ord, date: today() })
      .onConflictDoNothing()
      .returning({ id: hadithReads.id });
    if (!inserted.length) return;
    const spans = await getHadithSpans(categoryId);
    const bookmark = c.bookmarkBook != null && c.bookmarkOrd != null ? { book: c.bookmarkBook, ord: c.bookmarkOrd } : null;
    const move = advances(spans, bookmark, place, true);
    await db
      .update(hadithCategories)
      .set({ lastReadAt: new Date().toISOString(), ...(move ? { bookmarkBook: place.book, bookmarkOrd: place.ord } : {}) })
      .where(eq(hadithCategories.id, categoryId));
  });
}

/**
 * Takes one hadith off a category's board — the stray read that otherwise sat
 * there for good (2026-10-28: "there is no board for Hadith tracking"). A
 * bookmark standing on it goes back to the newest read left, or to none, as a
 * Qur'an category's does when a page is cleared from its wall.
 */
export async function removeHadithRead(categoryId: number, place: Place) {
  await transaction(async () => {
    await db
      .delete(hadithReads)
      .where(and(eq(hadithReads.categoryId, categoryId), eq(hadithReads.book, place.book), eq(hadithReads.ord, place.ord)));
    const [c] = await db.select().from(hadithCategories).where(eq(hadithCategories.id, categoryId)).limit(1);
    if (!c || c.bookmarkBook !== place.book || c.bookmarkOrd !== place.ord) return;
    await placeOnNewestRead(categoryId);
  });
}

/**
 * A whole chapter's row on the board at once — the hadith counterpart of
 * picking a juz on the Qur'an's wall (2026-10-28). Marking reads every hadith
 * of `fromOrd`–`toOrd` not yet read, today, and the place moves to the last of
 * them; clearing takes the row's reads off and puts a place that stood in it
 * back on the newest read left.
 */
export async function markHadithRange(categoryId: number, book: string, fromOrd: number, toOrd: number) {
  await transaction(async () => {
    const [c] = await db.select().from(hadithCategories).where(eq(hadithCategories.id, categoryId)).limit(1);
    if (!c) return;
    const day = today();
    const rows = [];
    for (let ord = fromOrd; ord <= toOrd; ord++) rows.push({ categoryId, book, ord, date: day });
    for (let i = 0; i < rows.length; i += 200) await db.insert(hadithReads).values(rows.slice(i, i + 200)).onConflictDoNothing();
    const spans = await getHadithSpans(categoryId);
    const bookmark = c.bookmarkBook != null && c.bookmarkOrd != null ? { book: c.bookmarkBook, ord: c.bookmarkOrd } : null;
    const last = { book, ord: toOrd };
    const move = advances(spans, bookmark, last, true);
    await db
      .update(hadithCategories)
      .set({ lastReadAt: new Date().toISOString(), ...(move ? { bookmarkBook: book, bookmarkOrd: toOrd } : {}) })
      .where(eq(hadithCategories.id, categoryId));
  });
}

export async function clearHadithRange(categoryId: number, book: string, fromOrd: number, toOrd: number) {
  await transaction(async () => {
    await db
      .delete(hadithReads)
      .where(
        and(
          eq(hadithReads.categoryId, categoryId),
          eq(hadithReads.book, book),
          sql`${hadithReads.ord} between ${fromOrd} and ${toOrd}`,
        ),
      );
    const [c] = await db.select().from(hadithCategories).where(eq(hadithCategories.id, categoryId)).limit(1);
    if (!c || c.bookmarkBook !== book || c.bookmarkOrd == null || c.bookmarkOrd < fromOrd || c.bookmarkOrd > toOrd) return;
    await placeOnNewestRead(categoryId);
  });
}

/** A place whose read was taken off goes back to the newest read left, or to none. */
async function placeOnNewestRead(categoryId: number) {
    const [newest] = await db
      .select({ book: hadithReads.book, ord: hadithReads.ord })
      .from(hadithReads)
      .where(eq(hadithReads.categoryId, categoryId))
      .orderBy(desc(hadithReads.date), desc(hadithReads.createdAt), desc(hadithReads.id))
      .limit(1);
    await db
      .update(hadithCategories)
      .set({ bookmarkBook: newest?.book ?? null, bookmarkOrd: newest?.ord ?? null })
      .where(eq(hadithCategories.id, categoryId));
}
