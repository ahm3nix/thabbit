import { and, asc, eq, gt } from 'drizzle-orm';

import { linesOf } from '@/lib/credit';
import { type DayStr } from '@/lib/dates';
import { linesTakenBack } from '@/lib/lineClear';
import { LINES_PER_PAGE } from '@/lib/target';
import { ayahThroughLine } from '@/mushaf/ayahAt';

import { db, transaction } from './client';
import { addLineDay, recordLinesRecited } from './credit';
import { logPageSpan } from './reading';
import { queueReminderSync } from './reminders';
import { clearLoggedData, rollBackStrandedBookmarks } from './reset';
import { categories, pageCredit, reviews } from './schema';

/**
 * Sets how many of a page's fifteen lines have been read — the one control
 * behind the page sheet's "Lines read" and the Clear screen's "Clear lines".
 *
 * Asked for on 2026-10-16, "clear by lines also": a page could only ever be
 * logged whole or cleared whole, so a reveal tapped once too often stayed on
 * the page for good. One number covers every case:
 *
 *  - **Fewer than it has** (the correction): lines come off, latest day first
 *    (`linesTakenBack`), and that day's count in `line_days` with them. A place
 *    the lines had put mid-page moves back to where the lines now end.
 *  - **More than it has**: recorded as lines read *today*, exactly as if they
 *    had been revealed (`recordLinesRecited`).
 *  - **All fifteen**: the page is logged, as "Mark as read today" does.
 *  - **A page logged this round, set under fifteen**: the review comes off
 *    (`clearLoggedData`, this page, this round) and the lines it keeps are
 *    credited to the day it had been logged, not to today.
 */
export async function setPageLines(input: {
  categoryId: number;
  page: number;
  lines: number;
  today: DayStr;
}): Promise<void> {
  const { categoryId, page, today } = input;
  const target = Math.max(0, Math.min(LINES_PER_PAGE, Math.floor(input.lines)));

  const [category] = await db.select().from(categories).where(eq(categories.id, categoryId)).limit(1);
  if (!category) return;

  const [logged] = await db
    .select({ date: reviews.date })
    .from(reviews)
    .where(and(eq(reviews.categoryId, categoryId), eq(reviews.page, page), gt(reviews.id, category.roundFrom)))
    .orderBy(asc(reviews.date))
    .limit(1);

  if (logged) {
    if (target >= LINES_PER_PAGE) return;
    await clearLoggedData({ categoryId, pages: [page], rounds: 'current' });
    if (target > 0) await recordLinesRecited({ categoryId, page, lines: target, date: logged.date as DayStr });
    queueReminderSync();
    return;
  }

  if (target >= LINES_PER_PAGE) {
    await logPageSpan({ categoryId, from: page, to: page, date: today });
    queueReminderSync();
    return;
  }

  const [credit] = await db
    .select()
    .from(pageCredit)
    .where(and(eq(pageCredit.categoryId, categoryId), eq(pageCredit.page, page)))
    .limit(1);
  const have = credit ? linesOf(credit.earned) : 0;

  if (target > have) {
    await recordLinesRecited({ categoryId, page, lines: target, date: today });
    queueReminderSync();
    return;
  }
  if (!credit || target === have) return;

  const next = linesTakenBack(credit, target);
  await transaction(async () => {
    const own = and(eq(pageCredit.categoryId, categoryId), eq(pageCredit.page, page));
    if (next.earned <= 0) await db.delete(pageCredit).where(own);
    else await db.update(pageCredit).set({ earned: next.earned, dayLines: next.dayLines }).where(own);
    if (next.fromDay > 0 && credit.day) await addLineDay(categoryId, credit.day as DayStr, -next.fromDay);

    // The place the lines had put mid-page goes back with them.
    if (category.bookmarkPage === page) {
      const reached = target > 0 ? ayahThroughLine(page, target) : undefined;
      const beyond =
        reached &&
        category.bookmarkSurah !== null &&
        category.bookmarkAyah !== null &&
        (category.bookmarkSurah > reached.surah ||
          (category.bookmarkSurah === reached.surah && category.bookmarkAyah > reached.ayah));
      if (reached) {
        // Only ever back: a place already behind where the lines now end stays.
        if (beyond) await db
          .update(categories)
          .set({ bookmarkSurah: reached.surah, bookmarkAyah: reached.ayah })
          .where(eq(categories.id, categoryId));
      } else {
        await rollBackStrandedBookmarks([categoryId], new Map([[categoryId, new Set([page])]]));
      }
    }
  });
  queueReminderSync();
}
