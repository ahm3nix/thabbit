/**
 * Page↔index arithmetic for the reader, in both single-page and two-page
 * (spread) mode.
 *
 * Two conventions decided here, both of them about the mushaf being an
 * **RTL book**:
 *
 * 1. **Spreads pair odd→even: (1,2), (3,4) … (603,604).** Open the cover of a
 *    mushaf and page 1 faces you on the right, with page 2 to its left. So the
 *    odd page is always the right-hand leaf and the even page the left.
 *
 * 2. **The list data is reversed, and `inverted` is not used.** A reversed array
 *    puts page 1 at the far right and page 604 at the far left, so dragging the
 *    page rightwards brings the next page in — the direction you turn a leaf in
 *    an Arabic book. Doing it with data rather than FlatList's `inverted` avoids
 *    that prop's `scaleX(-1)` transform, which on Android combines badly with
 *    view recycling and leaves cells blank.
 */
import { TOTAL_PAGES } from './mushaf';

export const TOTAL_SPREADS = TOTAL_PAGES / 2;

/** 1-based spread holding a page: pages 1,2 → 1; pages 3,4 → 2. */
export function spreadOf(page: number): number {
  return Math.ceil(page / 2);
}

/** The two leaves of a spread — `right` is the odd page, as in the print. */
export function pagesOfSpread(spread: number): { right: number; left: number } {
  const right = spread * 2 - 1;
  return { right, left: right + 1 };
}

/** How many cells the pager has in this mode. */
export function slotCount(dual: boolean): number {
  return dual ? TOTAL_SPREADS : TOTAL_PAGES;
}

/**
 * Position of a page in the reversed list. Page 1 sits at the last index (the
 * right-hand end), page 604 at index 0.
 */
export function indexOfPage(page: number, dual: boolean): number {
  return dual ? TOTAL_SPREADS - spreadOf(page) : TOTAL_PAGES - page;
}

/**
 * The page a list index represents — in dual mode the right-hand (odd) leaf,
 * which is the one the header names and the one a review defaults to.
 */
export function pageOfIndex(index: number, dual: boolean): number {
  return dual ? pagesOfSpread(TOTAL_SPREADS - index).right : TOTAL_PAGES - index;
}

/** Every page visible in the cell holding `page`. */
export function pagesInSlotOf(page: number, dual: boolean): number[] {
  if (!dual) return [page];
  const { right, left } = pagesOfSpread(spreadOf(page));
  return [right, left];
}
