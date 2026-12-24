import { LINE, LINES_PER_PAGE, roundTarget } from './target';

/**
 * Taking lines back off a page that is part-read.
 *
 * Asked for on 2026-10-16: "clear by lines also". A reveal tapped once too often
 * left a page standing at more lines than were recited, and nothing short of
 * clearing the whole page could correct it — and the Clear screen could not
 * even see a page that had only lines on it.
 *
 * Pure: the database side is `setPageLines` in `src/db/credit.ts`.
 *
 * The lines come off the **latest** day first — `dayLines` is what the last
 * day worked put on the page, and that is the reading most likely to be the
 * mistake. Whatever is taken from it is also taken from that day's count in
 * `line_days`, so the day it was credited to stops counting it.
 */
export function linesTakenBack(
  credit: { earned: number; dayLines: number },
  lines: number,
): { earned: number; dayLines: number; fromDay: number } {
  const keep = Math.max(0, Math.min(LINES_PER_PAGE - 1, Math.floor(lines)));
  const earned = roundTarget(keep * LINE);
  if (earned >= credit.earned) return { earned: credit.earned, dayLines: credit.dayLines, fromDay: 0 };
  const removed = roundTarget(credit.earned - earned);
  const fromDay = roundTarget(Math.min(credit.dayLines, removed));
  return { earned, dayLines: roundTarget(credit.dayLines - fromDay), fromDay };
}
