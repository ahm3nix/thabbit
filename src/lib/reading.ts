import { isValidPage, pageInfo } from './mushaf';
import { pagesInSlotOf } from './mushafSpread';

/**
 * When looking at a page counts as having read it.
 *
 * Kept pure and out of `src/db/reading.ts` so jest can exercise it without
 * expo-sqlite, which has no Node build.
 */

/**
 * How long a *single* page has to stay on screen before it is recorded.
 *
 * The number is a judgement, not a measurement, and it is deliberately at the
 * generous end. The cost of the two mistakes is not symmetrical: missing a page
 * the user did read is a tile they can fill by looking at it again, while
 * recording a page they only flicked past puts a lie on the wall. Fifteen
 * seconds outlasts any page-turn, any pause to find your place, and any glance
 * at a page on the way past — while still being shorter than reading one.
 */
export const DWELL_MS_PER_PAGE = 15_000;

/*
 * There was a `dwellFor(pageCount)` here — fifteen seconds a page, so a spread
 * waited thirty and then recorded both leaves at once.
 *
 * The arithmetic was right and the behaviour was wrong. Held sideways, the user
 * finished the right-hand page well inside the thirty seconds and turned over,
 * which restarted the clock and recorded nothing at all — the only way to make a
 * page land was to turn the phone upright first. So the wait is now spent one
 * page at a time, in reading order, by `tickDwell` in `src/lib/dwell.ts`: the
 * right-hand leaf lands at fifteen seconds on its own, and only then does the
 * left one start counting. Two pages still cost two pages' worth of evidence.
 */

/**
 * How long the "logged" pill stays up while it is still offering an undo.
 *
 * Longer than the pill's usual life, because reading a pill, deciding it is
 * wrong and reaching for it is slower than reading a pill. Shorter than even the
 * dwell (`DWELL_MS_PER_PAGE`), so the offer is always gone before
 * another page could record itself and make it ambiguous which one the button
 * would take back.
 */
export const UNDO_MS = 6_000;

/**
 * How long the pill stays up when it is also **asking** something.
 *
 * Longer than `UNDO_MS` for the reason that number is longer than `FLASH_MS`:
 * reading a pill is quick, deciding something is not. Undo is one button and a
 * yes-or-no; "how did it go" is a question with three answers, and answering it
 * means thinking about the page you have just read rather than about the pill.
 *
 * Still under `DWELL_MS_PER_PAGE`, which is the constraint that actually binds:
 * the offer has to be gone before another page can record itself, or it becomes
 * ambiguous which page the answer was about. Ten seconds leaves five.
 *
 * Missing it is no longer permanent either way — an unrated page stores `null`
 * rather than a 3, and the history screen can set it afterwards. This is about
 * making the easy path wide enough, not about making it the only one.
 */
export const RATE_MS = 10_000;

/**
 * The pages a dwell should record — one upright, both leaves of a spread
 * sideways. In a two-page spread the user can see both, so both count.
 */
export function pagesOnScreen(page: number, dual: boolean): number[] {
  if (!isValidPage(page)) return [];
  return pagesInSlotOf(page, dual).filter(isValidPage);
}

/**
 * The page to turn to when the ayah popup steps onto `target`, or null when
 * that page is already on screen. Reported 2026-11-03: stepping past the end of
 * a page moved the translation on and left the page behind it.
 */
export function pageToFollow(target: number | undefined, page: number, dual: boolean): number | null {
  if (!target || !isValidPage(target)) return null;
  return pagesOnScreen(page, dual).includes(target) ? null : target;
}

/**
 * The last ayah on a page.
 *
 * This is a guess, and it is the best one available: the mushaf images are
 * scans with no text layer, so nothing can tell where on the page the user
 * actually stopped. Reading a page through ends at its last ayah, which is what
 * this returns; anyone who stopped mid-page can correct it from the Log button.
 *
 * The last surah in the page's list is the one furthest through the mushaf,
 * because `assets/pages.json` stores them in reading order.
 */
export function endOfPage(page: number): { surah: number; ayah: number } | null {
  const surahs = pageInfo(page)?.surahs;
  if (!surahs?.length) return null;
  const last = surahs[surahs.length - 1];
  return { surah: last.id, ayah: last.to };
}
