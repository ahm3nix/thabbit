import { TOTAL_PAGES, pageInfo } from '../mushaf';
import { ayahCount, pageOfAyah } from '../mushafNav';
import { DWELL_MS_PER_PAGE, UNDO_MS, endOfPage, pageToFollow, pagesOnScreen } from '../reading';

describe('DWELL_MS_PER_PAGE', () => {
  // The number is a judgement, but these two bounds are not: below a second it
  // would fire mid-swipe, and above a minute it would miss real reading.
  it('is long enough to outlast a page turn and short enough to catch a read page', () => {
    expect(DWELL_MS_PER_PAGE).toBeGreaterThanOrEqual(3_000);
    expect(DWELL_MS_PER_PAGE).toBeLessThanOrEqual(30_000);
  });
});

describe('UNDO_MS', () => {
  it('closes the offer before another page could record itself', () => {
    // Otherwise two logs could be on screen at once and it would be ambiguous
    // which one Undo takes back. Every page now costs the same wait, whichever
    // way the phone is held, so that is the one figure to measure against.
    expect(UNDO_MS).toBeLessThan(DWELL_MS_PER_PAGE);
  });

  it('is long enough to read the pill and reach for it', () => {
    expect(UNDO_MS).toBeGreaterThanOrEqual(3_000);
  });
});

describe('pagesOnScreen', () => {
  it('is just the page when reading one at a time', () => {
    expect(pagesOnScreen(11, false)).toEqual([11]);
  });

  it('is both leaves of a spread, because you can see both', () => {
    expect(pagesOnScreen(11, true)).toEqual([11, 12]);
    expect(pagesOnScreen(12, true)).toEqual([11, 12]);
  });

  it('pairs odd to even the way the print does', () => {
    expect(pagesOnScreen(1, true)).toEqual([1, 2]);
    expect(pagesOnScreen(603, true)).toEqual([603, 604]);
  });

  it('records nothing for a page off the end of the mushaf', () => {
    expect(pagesOnScreen(0, false)).toEqual([]);
    expect(pagesOnScreen(TOTAL_PAGES + 1, false)).toEqual([]);
    expect(pagesOnScreen(-3, true)).toEqual([]);
  });

  it('never returns a page outside the mushaf, in either mode', () => {
    for (let p = 1; p <= TOTAL_PAGES; p++) {
      for (const dual of [false, true]) {
        for (const got of pagesOnScreen(p, dual)) {
          expect(got).toBeGreaterThanOrEqual(1);
          expect(got).toBeLessThanOrEqual(TOTAL_PAGES);
        }
      }
    }
  });
});

describe('endOfPage', () => {
  it('is the last ayah printed on the page', () => {
    // Page 1 is Al-Fatihah entire.
    expect(endOfPage(1)).toEqual({ surah: 1, ayah: 7 });
  });

  it('takes the later surah when a page holds more than one', () => {
    const last = pageInfo(604)!.surahs.at(-1)!;
    expect(endOfPage(604)).toEqual({ surah: last.id, ayah: last.to });
    // 604 closes the mushaf, so that has to be the final ayah of An-Nas.
    expect(endOfPage(604)).toEqual({ surah: 114, ayah: ayahCount(114) });
  });

  it('returns null off the end rather than guessing', () => {
    expect(endOfPage(0)).toBeNull();
    expect(endOfPage(TOTAL_PAGES + 1)).toBeNull();
  });

  it('names a real ayah for every page in the mushaf', () => {
    for (let p = 1; p <= TOTAL_PAGES; p++) {
      const end = endOfPage(p);
      expect(end).not.toBeNull();
      expect(end!.ayah).toBeGreaterThanOrEqual(1);
      expect(end!.ayah).toBeLessThanOrEqual(ayahCount(end!.surah));
    }
  });

  /**
   * The guess has to land on the page it came from, or the bookmark would send
   * the reader somewhere the user never was.
   */
  it('resolves back to the same page it was taken from', () => {
    for (let p = 1; p <= TOTAL_PAGES; p++) {
      const end = endOfPage(p)!;
      expect(pageOfAyah(end.surah, end.ayah)).toBe(p);
    }
  });
});

describe('pageToFollow', () => {
  it('turns forwards and backwards when the ayah has left the page', () => {
    expect(pageToFollow(12, 11, false)).toBe(12);
    expect(pageToFollow(10, 11, false)).toBe(10);
  });

  it('stays when the ayah is on the page, or on either side of a spread', () => {
    expect(pageToFollow(11, 11, false)).toBeNull();
    for (const p of pagesOnScreen(11, true)) expect(pageToFollow(p, 11, true)).toBeNull();
  });

  it('turns from a spread only when the ayah is off both sides', () => {
    const last = Math.max(...pagesOnScreen(11, true));
    expect(pageToFollow(last + 1, 11, true)).toBe(last + 1);
  });

  it('ignores an ayah with no page', () => {
    expect(pageToFollow(undefined, 11, false)).toBeNull();
    expect(pageToFollow(0, 11, false)).toBeNull();
  });
});
