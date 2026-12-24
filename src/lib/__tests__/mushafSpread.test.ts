import { TOTAL_PAGES } from '../mushaf';
import {
  TOTAL_SPREADS,
  indexOfPage,
  pageOfIndex,
  pagesInSlotOf,
  pagesOfSpread,
  slotCount,
  spreadOf,
} from '../mushafSpread';

describe('spreadOf / pagesOfSpread', () => {
  it('pairs the odd page with the even one after it', () => {
    expect(spreadOf(1)).toBe(1);
    expect(spreadOf(2)).toBe(1);
    expect(spreadOf(3)).toBe(2);
    expect(spreadOf(604)).toBe(TOTAL_SPREADS);
  });

  it('puts the odd page on the right, as the print does', () => {
    expect(pagesOfSpread(1)).toEqual({ right: 1, left: 2 });
    expect(pagesOfSpread(2)).toEqual({ right: 3, left: 4 });
    expect(pagesOfSpread(TOTAL_SPREADS)).toEqual({ right: 603, left: 604 });
  });

  it('covers all 604 pages across 302 spreads with no gaps or repeats', () => {
    const seen = new Set<number>();
    for (let s = 1; s <= TOTAL_SPREADS; s++) {
      const { right, left } = pagesOfSpread(s);
      seen.add(right);
      seen.add(left);
    }
    expect(seen.size).toBe(TOTAL_PAGES);
    expect(TOTAL_SPREADS).toBe(302);
  });
});

describe('slotCount', () => {
  it('is one cell per page, or one per spread', () => {
    expect(slotCount(false)).toBe(TOTAL_PAGES);
    expect(slotCount(true)).toBe(TOTAL_SPREADS);
  });
});

/**
 * The list is reversed so that page 1 is at the right-hand end. These are the
 * assertions that catch an off-by-one opening the reader on the wrong page —
 * the failure that is invisible in a unit test but obvious on the device.
 */
describe('indexOfPage / pageOfIndex, single page', () => {
  it('puts page 1 last and page 604 first', () => {
    expect(indexOfPage(1, false)).toBe(TOTAL_PAGES - 1);
    expect(indexOfPage(TOTAL_PAGES, false)).toBe(0);
  });

  it('round-trips every page', () => {
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      expect(pageOfIndex(indexOfPage(page, false), false)).toBe(page);
    }
  });

  it('never produces an index off the list', () => {
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const i = indexOfPage(page, false);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(slotCount(false));
    }
  });

  it('advances one index per page, descending', () => {
    expect(indexOfPage(2, false)).toBe(indexOfPage(1, false) - 1);
  });
});

describe('indexOfPage / pageOfIndex, dual page', () => {
  it('puts the first spread last and the last spread first', () => {
    expect(indexOfPage(1, true)).toBe(TOTAL_SPREADS - 1);
    expect(indexOfPage(2, true)).toBe(TOTAL_SPREADS - 1);
    expect(indexOfPage(604, true)).toBe(0);
  });

  it('maps both leaves of a spread to the same cell', () => {
    for (let page = 1; page <= TOTAL_PAGES; page += 2) {
      expect(indexOfPage(page, true)).toBe(indexOfPage(page + 1, true));
    }
  });

  it('resolves a cell to its right-hand leaf', () => {
    expect(pageOfIndex(TOTAL_SPREADS - 1, true)).toBe(1);
    expect(pageOfIndex(0, true)).toBe(603);
  });

  it('never produces an index off the list', () => {
    for (let page = 1; page <= TOTAL_PAGES; page++) {
      const i = indexOfPage(page, true);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(slotCount(true));
    }
  });
});

describe('pagesInSlotOf', () => {
  it('is the page itself when reading one page at a time', () => {
    expect(pagesInSlotOf(300, false)).toEqual([300]);
  });

  it('is both leaves, right first, in dual mode', () => {
    expect(pagesInSlotOf(1, true)).toEqual([1, 2]);
    expect(pagesInSlotOf(2, true)).toEqual([1, 2]);
    expect(pagesInSlotOf(300, true)).toEqual([299, 300]);
  });
});
