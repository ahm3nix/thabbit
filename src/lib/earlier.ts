/**
 * Which of a day's pages to mark as read before that day — the choice behind
 * the "read on another day?" sheet, kept out of `src/db/reading.ts` so jest can
 * check it.
 *
 * Counted in **pages**, the unit the plan card says "read today" in. It used to
 * count rows, so a page logged twice, or re-read, or read outside the range,
 * made the sheet name a different number from the card it was opened from.
 */

export type DayPage = {
  page: number;
  /** Any row of this page that day was timed by the reader. */
  timed: boolean;
  /** The page's first row that day, for a stable order. */
  firstId: number;
};

/**
 * The pages to move so that `keep` remain as that day's reading.
 *
 * Typed-in pages go first: a page the reader timed is the surest sign of a
 * page really read that day, and the trouble this fixes is a backlog typed in
 * by hand. Among equals, the earliest logged go first, since a backlog is
 * usually what gets written down before the day's own reading.
 */
export function pagesToMoveEarlier(pages: readonly DayPage[], keep: number): number[] {
  const n = Math.max(0, pages.length - Math.max(0, Math.floor(keep)));
  return [...pages]
    .sort((a, b) => Number(a.timed) - Number(b.timed) || a.firstId - b.firstId)
    .slice(0, n)
    .map((p) => p.page);
}
