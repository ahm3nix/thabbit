import {
  advancesBookmark,
  revealAdvancesBookmark,
  inSpans,
  mergeSpans,
  rangeProgress,
  rangeSize,
  isAutoBookmark,
  movedBookmark,
  normalizeRange,
  NO_BOOKMARK,
  pagesCovered,
  remainingSplit,
  resumePageOf,
  resumePoint,
  firstUnread,
  nextSpanStart,
  spanEndBefore,
  rolledBackBookmark,
  spansProgress,
  spansSize,
  type BookmarkState,
} from '../bookmark';
import { endOfPage } from '../reading';
import { TOTAL_PAGES } from '../mushaf';

describe('pagesCovered', () => {
  it('credits only the page itself on the very first log', () => {
    // Someone joining at page 300 has not read 1..300, and the tracking grid would
    // repeat that lie forever.
    expect(pagesCovered(null, 300)).toEqual([300]);
  });

  it('covers both ends when the bookmark moves forward', () => {
    // You stopped mid-page 10, so you finished 10 as well as 11 and 12.
    expect(pagesCovered(10, 12)).toEqual([10, 11, 12]);
  });

  it('records a single page when the bookmark stays put', () => {
    expect(pagesCovered(42, 42)).toEqual([42]);
  });

  it('still credits a backwards move — re-reading is revision', () => {
    expect(pagesCovered(12, 10)).toEqual([10, 11, 12]);
  });

  it('records nothing for a page off the mushaf', () => {
    expect(pagesCovered(1, 0)).toEqual([]);
    expect(pagesCovered(1, TOTAL_PAGES + 1)).toEqual([]);
    expect(pagesCovered(1, 1.5)).toEqual([]);
  });
});

describe('normalizeRange', () => {
  it('leaves a sane range alone', () => {
    expect(normalizeRange(1, 604)).toEqual({ from: 1, to: 604 });
    expect(normalizeRange(50, 100)).toEqual({ from: 50, to: 100 });
  });

  it('puts a backwards range the right way round', () => {
    expect(normalizeRange(100, 50)).toEqual({ from: 50, to: 100 });
  });

  it('pulls out-of-range ends back onto the mushaf', () => {
    expect(normalizeRange(0, 9999)).toEqual({ from: 1, to: TOTAL_PAGES });
    expect(normalizeRange(-10, -5)).toEqual({ from: 1, to: 1 });
  });

  it('survives junk rather than producing an empty range', () => {
    expect(normalizeRange(NaN, NaN)).toEqual({ from: 1, to: TOTAL_PAGES });
  });

  it('allows a single-page range', () => {
    expect(normalizeRange(7, 7)).toEqual({ from: 7, to: 7 });
    expect(rangeSize({ from: 7, to: 7 })).toBe(1);
  });
});

describe('rangeProgress', () => {
  const range = { from: 100, to: 109 }; // ten pages

  it('counts distinct pages inside the range', () => {
    const p = rangeProgress(range, [100, 101, 102]);
    expect(p).toMatchObject({ done: 3, total: 10, remaining: 7 });
    expect(p.fraction).toBeCloseTo(0.3);
  });

  it('never double-counts a re-read page', () => {
    expect(rangeProgress(range, [100, 100, 100, 101]).done).toBe(2);
  });

  it('ignores pages outside the range', () => {
    // The whole point of a per-category range: work elsewhere is not this range.
    expect(rangeProgress(range, [1, 50, 99, 110, 604]).done).toBe(0);
  });

  it('reports a finished range as exactly full', () => {
    const all = Array.from({ length: 10 }, (_, i) => 100 + i);
    expect(rangeProgress(range, all)).toMatchObject({ done: 10, remaining: 0, fraction: 1 });
  });

  it('is empty and safe with nothing logged', () => {
    expect(rangeProgress(range, [])).toMatchObject({ done: 0, fraction: 0, remaining: 10 });
  });

  it('cannot exceed 1 even if the data is odd', () => {
    const tiny = { from: 5, to: 5 };
    expect(rangeProgress(tiny, [5, 5, 5]).fraction).toBe(1);
  });
});

/**
 * A category's tracking range is optional, and the app says "no range" with
 * nulls rather than with 1-604. These cover the reading of that, which is what
 * `trackRange` in src/lib/categoryRules.ts does and what the wall depends on.
 */
describe('an optional tracking range', () => {
  const range = (from: number | null, to: number | null) => ({
    from: from ?? 1,
    to: to ?? TOTAL_PAGES,
  });

  it('reads no range at all as the whole mushaf', () => {
    expect(range(null, null)).toEqual({ from: 1, to: TOTAL_PAGES });
    expect(rangeSize(range(null, null))).toBe(TOTAL_PAGES);
  });

  it('reads one open end as running to the end of the mushaf', () => {
    expect(range(500, null)).toEqual({ from: 500, to: TOTAL_PAGES });
    expect(range(null, 21)).toEqual({ from: 1, to: 21 });
  });

  /**
   * The promise made in the category editor: narrowing a range hides pages, it
   * never deletes them. Reviews are append-only, so the same set of covered
   * pages has to reappear when the range is widened again.
   */
  it('hides pages outside a narrowed range, and gives them back when widened', () => {
    const read = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

    const wide = rangeProgress(range(1, 21), read);
    expect(wide.done).toBe(11);

    const narrow = rangeProgress(range(1, 10), read);
    expect(narrow.done).toBe(10);
    expect(narrow.remaining).toBe(0);

    // Same reviews, range widened back — page 11 returns rather than being lost.
    const widened = rangeProgress(range(1, 21), read);
    expect(widened.done).toBe(11);
    expect(widened).toEqual(wide);
  });

  it('counts nothing when the range sits away from everything read', () => {
    expect(rangeProgress(range(500, 604), [1, 2, 3]).done).toBe(0);
  });
});

describe('advancesBookmark', () => {
  it('takes the first page read under a category that has none', () => {
    expect(advancesBookmark(null, 1)).toBe(true);
    expect(advancesBookmark(null, 421)).toBe(true);
  });

  it('follows reading forwards', () => {
    expect(advancesBookmark(421, 422)).toBe(true);
    expect(advancesBookmark(421, 604)).toBe(true);
  });

  /**
   * The bug this exists for: every card on Today claiming the same place.
   *
   * Auto-sync wrote whichever page the dwell last landed on, so simply opening a
   * category and sitting on the page in front of you re-stamped where you had
   * got to — and a category with nothing read yet opens at the start of its
   * range, which for whole-mushaf categories is page 1 for all of them. The
   * pages themselves were logged correctly the whole time, which is why the wall
   * looked right while the cards did not.
   */
  it('does not let a page you are re-reading undo how far you have come', () => {
    expect(advancesBookmark(421, 400)).toBe(false);
    expect(advancesBookmark(421, 1)).toBe(false);
  });

  it('does not re-stamp the page it is already on', () => {
    expect(advancesBookmark(421, 421)).toBe(false);
    expect(advancesBookmark(421, 421, true)).toBe(false);
  });

  /**
   * 2026-10-28: read to 41, a stray 572 logged and removed, its neighbour left
   * standing — and reading 42 could never bring the place back, because 42 was
   * "behind" it. A page not read this round is new reading, not revision.
   */
  it('follows new ground backwards, past a stray page far ahead', () => {
    expect(advancesBookmark(571, 42, true)).toBe(true);
    expect(advancesBookmark(571, 42, false)).toBe(false);
  });
});

describe('isAutoBookmark', () => {
  const end = endOfPage(1)!;

  it('recognises the ayah auto-sync would have written', () => {
    expect(isAutoBookmark({ bookmarkPage: 1, bookmarkSurah: end.surah, bookmarkAyah: end.ayah }))
      .toBe(true);
  });

  it('protects an ayah the user typed themselves', () => {
    // Mid-page. Nothing in `reviews` could reconstruct this, so nothing may
    // overwrite it either.
    expect(isAutoBookmark({ bookmarkPage: 1, bookmarkSurah: 1, bookmarkAyah: 3 })).toBe(false);
  });

  it('has nothing to protect when no ayah is stored', () => {
    expect(isAutoBookmark({ bookmarkPage: 5, bookmarkSurah: null, bookmarkAyah: null })).toBe(true);
  });

  it('protects an ayah with no page to check it against', () => {
    // Only reachable through a restored backup. Unprovable means the user's.
    expect(isAutoBookmark({ bookmarkPage: null, bookmarkSurah: 2, bookmarkAyah: 30 })).toBe(false);
  });
});

describe('rolledBackBookmark', () => {
  const auto = (page: number): BookmarkState => {
    const end = endOfPage(page)!;
    return {
      bookmarkPage: page,
      bookmarkSurah: end.surah,
      bookmarkAyah: end.ayah,
      lastReadAt: '2026-08-05T10:00:00.000Z',
    };
  };

  it('falls back onto the newest entry left', () => {
    const next = rolledBackBookmark(auto(20), { page: 19, at: '2026-08-04 09:00:00' });
    expect(next.bookmarkPage).toBe(19);
    expect(next.lastReadAt).toBe('2026-08-04 09:00:00');
    expect(next.bookmarkAyah).toBe(endOfPage(19)!.ayah);
  });

  it('empties the category when the last entry goes', () => {
    // Has to match what a category looks like before anything was read under
    // it, or Today would show a card claiming a page that no longer exists.
    expect(rolledBackBookmark(auto(20), null)).toEqual(NO_BOOKMARK);
  });

  it('leaves a hand-typed bookmark exactly as it was', () => {
    const typed: BookmarkState = {
      bookmarkPage: 20,
      bookmarkSurah: 2,
      bookmarkAyah: 141,
      lastReadAt: '2026-08-05T10:00:00.000Z',
    };
    expect(rolledBackBookmark(typed, { page: 19, at: '2026-08-04 09:00:00' })).toEqual(typed);
    expect(rolledBackBookmark(typed, null)).toEqual(typed);
  });
});

describe('movedBookmark', () => {
  const auto = (page: number): BookmarkState => {
    const end = endOfPage(page)!;
    return {
      bookmarkPage: page,
      bookmarkSurah: end.surah,
      bookmarkAyah: end.ayah,
      lastReadAt: '2026-08-05T10:00:00.000Z',
    };
  };

  it('follows the entry to its corrected page', () => {
    const next = movedBookmark(auto(20), 20, 25);
    expect(next.bookmarkPage).toBe(25);
    expect(next.bookmarkAyah).toBe(endOfPage(25)!.ayah);
  });

  it('keeps lastReadAt — the entry was mis-numbered, not mis-timed', () => {
    expect(movedBookmark(auto(20), 20, 25).lastReadAt).toBe('2026-08-05T10:00:00.000Z');
  });

  it('ignores an entry the bookmark was never on', () => {
    const current = auto(20);
    expect(movedBookmark(current, 7, 8)).toEqual(current);
  });

  it('will not drag a hand-typed ayah to another page', () => {
    const typed: BookmarkState = {
      bookmarkPage: 20,
      bookmarkSurah: 2,
      bookmarkAyah: 141,
      lastReadAt: null,
    };
    expect(movedBookmark(typed, 20, 25)).toEqual(typed);
  });
});

/**
 * A category holds several ranges, and nothing stops two of them crossing —
 * "Al-Baqarah" and "juz 1" are both real things to name and they share pages 2
 * to 21. Every count over a set of ranges goes through the merge, because the
 * sum of the sizes would put more pages in the denominator than the mushaf has.
 */
describe('mergeSpans', () => {
  it('leaves separate stretches alone, in page order', () => {
    expect(
      mergeSpans([
        { from: 582, to: 604 },
        { from: 2, to: 49 },
      ]),
    ).toEqual([
      { from: 2, to: 49 },
      { from: 582, to: 604 },
    ]);
  });

  it('folds an overlap into one', () => {
    expect(
      mergeSpans([
        { from: 2, to: 49 },
        { from: 20, to: 60 },
      ]),
    ).toEqual([{ from: 2, to: 60 }]);
  });

  it('folds a range wholly inside another', () => {
    expect(
      mergeSpans([
        { from: 1, to: 100 },
        { from: 20, to: 30 },
      ]),
    ).toEqual([{ from: 1, to: 100 }]);
  });

  it('joins two that merely touch, because the pages they cover are continuous', () => {
    expect(
      mergeSpans([
        { from: 1, to: 10 },
        { from: 11, to: 20 },
      ]),
    ).toEqual([{ from: 1, to: 20 }]);
  });

  it('is empty for no spans at all', () => {
    expect(mergeSpans([])).toEqual([]);
  });
});

describe('spansSize', () => {
  it('adds up separate stretches', () => {
    expect(
      spansSize([
        { from: 1, to: 10 },
        { from: 101, to: 110 },
      ]),
    ).toBe(20);
  });

  it('counts an overlapped page once, not twice', () => {
    expect(
      spansSize([
        { from: 1, to: 10 },
        { from: 5, to: 14 },
      ]),
    ).toBe(14);
  });
});

describe('inSpans', () => {
  it('finds a page in any of them', () => {
    const spans = [
      { from: 2, to: 49 },
      { from: 582, to: 604 },
    ];
    expect(inSpans(spans, 2)).toBe(true);
    expect(inSpans(spans, 604)).toBe(true);
    expect(inSpans(spans, 300)).toBe(false);
  });
});

describe('spansProgress', () => {
  it('counts covered pages across every range', () => {
    const p = spansProgress(
      [
        { from: 1, to: 10 },
        { from: 101, to: 110 },
      ],
      [1, 2, 105],
    );
    expect(p).toEqual({ done: 3, total: 20, fraction: 3 / 20, remaining: 17 });
  });

  it('ignores pages outside all of them', () => {
    const p = spansProgress([{ from: 1, to: 10 }], [1, 2, 500]);
    expect(p.done).toBe(2);
  });

  /**
   * The bar has to be able to reach its end. With overlapping ranges counted by
   * sum rather than union, `total` would be 14 while only 10 pages exist to
   * read — a category permanently stuck at 71%.
   */
  it('can reach the end when two ranges overlap', () => {
    const spans = [
      { from: 1, to: 10 },
      { from: 1, to: 4 },
    ];
    const p = spansProgress(spans, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(p.total).toBe(10);
    expect(p.remaining).toBe(0);
    expect(p.fraction).toBe(1);
  });
});

/**
 * The complaint this answers: "I enter resume, it comes the logged page not new
 * page — it should come the next one where I left off." A bookmark is the last
 * page *read*, so carrying on has to start after it.
 */
describe('resumePageOf', () => {
  const auto = (page: number) => {
    const end = endOfPage(page)!;
    return { bookmarkPage: page, bookmarkSurah: end.surah, bookmarkAyah: end.ayah };
  };
  const whole = [{ from: 1, to: TOTAL_PAGES }];

  it('opens the page after the one that was finished', () => {
    expect(resumePageOf(auto(20), whole)).toBe(21);
  });

  it('says nothing about a category with nothing read', () => {
    expect(resumePageOf({ bookmarkPage: null, bookmarkSurah: null, bookmarkAyah: null }, whole)).toBe(
      null,
    );
  });

  it('stays on a page left unfinished mid-way', () => {
    // A hand-typed ayah that is not the page's last: reading stopped inside it.
    expect(resumePageOf({ bookmarkPage: 20, bookmarkSurah: 2, bookmarkAyah: 141 }, whole)).toBe(20);
  });

  it('steps into the next stretch the category tracks', () => {
    const spans = [
      { from: 2, to: 21 },
      { from: 50, to: 60 },
    ];
    expect(resumePageOf(auto(21), spans)).toBe(50);
    expect(resumePageOf(auto(10), spans)).toBe(11);
  });

  it('stays put at the end of the last stretch', () => {
    // Nothing further belongs to this category; Today offers the next round.
    expect(resumePageOf(auto(21), [{ from: 2, to: 21 }])).toBe(21);
  });

  it('stays put at the end of the mushaf', () => {
    expect(resumePageOf(auto(TOTAL_PAGES), whole)).toBe(TOTAL_PAGES);
  });

  it('advances by one from a page outside every stretch', () => {
    // Read past what was tracked. Still forwards, just not into a range.
    expect(resumePageOf(auto(100), [{ from: 2, to: 21 }])).toBe(101);
  });

  it('never leaves the mushaf', () => {
    for (let p = 1; p <= TOTAL_PAGES; p++) {
      const next = resumePageOf(auto(p), whole)!;
      expect(next).toBeGreaterThanOrEqual(1);
      expect(next).toBeLessThanOrEqual(TOTAL_PAGES);
    }
  });
});

/**
 * The complaint this answers, in his words: *"in range if i haven't finished
 * any page then it continue me from that page not from the next page"*. The
 * bookmark alone cannot say that — it only knows the furthest page reached — so
 * this asks the logged pages which ones the range is still missing.
 */
describe('resumePoint', () => {
  const auto = (page: number) => {
    const end = endOfPage(page)!;
    return { bookmarkPage: page, bookmarkSurah: end.surah, bookmarkAyah: end.ayah };
  };
  const none = { bookmarkPage: null, bookmarkSurah: null, bookmarkAyah: null };
  const span = [{ from: 10, to: 20 }];
  const covered = (...pages: number[]) => new Set(pages);

  it('opens a fresh round at the start of the range', () => {
    expect(resumePoint(none, span, covered())).toEqual({ page: 10, reason: 'start' });
  });

  it('carries straight on when nothing behind was skipped', () => {
    expect(resumePoint(auto(12), span, covered(10, 11, 12))).toEqual({
      page: 13,
      reason: 'continue',
    });
  });

  it('carries on past a skipped page while the range has pages ahead', () => {
    // 13 was jumped over. Resuming goes on from 15; Tracking offers 13.
    expect(resumePoint(auto(15), span, covered(10, 11, 12, 14, 15))).toEqual({
      page: 16,
      reason: 'continue',
    });
  });

  it('goes back for a skipped page once nothing is left ahead', () => {
    const rest = Array.from({ length: 7 }, (_, i) => 14 + i);
    expect(resumePoint(auto(20), span, covered(10, 11, 12, ...rest))).toEqual({
      page: 13,
      reason: 'gap',
    });
  });

  it('says the range is finished once every page of it is covered', () => {
    const all = covered(...Array.from({ length: 11 }, (_, i) => 10 + i));
    expect(resumePoint(auto(20), span, all)).toEqual({ page: 20, reason: 'finished' });
  });

  it('does not call pages before the round started a gap', () => {
    // Joined a whole-mushaf category at 300. One to 299 were never this round's
    // reading, and sending them to page 1 is the old `pagesCovered` lie again.
    const whole = [{ from: 1, to: TOTAL_PAGES }];
    expect(resumePoint(auto(302), whole, covered(300, 301, 302))).toEqual({
      page: 303,
      reason: 'continue',
    });
  });

  it('goes to the pages before where the round began once the end is reached', () => {
    // Juz 25 begun at 490 and read to its end: 482-489 are still unread.
    const juz = [{ from: 482, to: 501 }];
    const read = covered(...Array.from({ length: 12 }, (_, i) => 490 + i));
    expect(resumePoint(auto(501), juz, read)).toEqual({ page: 482, reason: 'gap' });
  });

  it('jumps on to the next unread page after a gap is filled', () => {
    // Went back for 13; 14 and 15 were already read.
    expect(resumePoint(auto(13), span, covered(10, 11, 12, 13, 14, 15))).toEqual({ page: 16, reason: 'continue' });
  });

  it('stays on a part-revealed page whose reached ayah is the page end', () => {
    expect(resumePoint(auto(15), span, covered())).toEqual({ page: 15, reason: 'continue' });
  });

  it('steps into the next stretch rather than reading between them', () => {
    const spans = [
      { from: 2, to: 4 },
      { from: 50, to: 52 },
    ];
    expect(resumePoint(auto(4), spans, covered(2, 3, 4))).toEqual({ page: 50, reason: 'continue' });
  });

  it('keeps a hand-typed ayah on its own page', () => {
    // Stopped mid-page 20 and said so. The log saying 20 is covered does not
    // override the sentence the user typed.
    expect(resumePoint({ bookmarkPage: 20, bookmarkSurah: 2, bookmarkAyah: 141 }, span, covered(20)))
      .toEqual({ page: 20, reason: 'continue' });
  });

  it('falls back to the bookmark when the round has nothing inside the range', () => {
    // Every logged page is outside what this category tracks.
    expect(resumePoint(auto(100), span, covered(100))).toEqual({ page: 101, reason: 'continue' });
  });
});

describe('firstUnread', () => {
  it('finds the first page the log is missing', () => {
    expect(firstUnread([{ from: 1, to: 5 }], new Set([1, 2, 4]))).toBe(3);
  });

  it('starts where it is told to', () => {
    expect(firstUnread([{ from: 1, to: 5 }], new Set([1, 2, 4]), 4)).toBe(5);
  });

  it('crosses into the next stretch', () => {
    const spans = [
      { from: 1, to: 2 },
      { from: 9, to: 10 },
    ];
    expect(firstUnread(spans, new Set([1, 2]))).toBe(9);
  });

  it('answers null when nothing is left', () => {
    expect(firstUnread([{ from: 1, to: 2 }], new Set([1, 2]))).toBe(null);
  });
});

describe('the edges of a stretch', () => {
  const spans = [
    { from: 2, to: 21 },
    { from: 50, to: 60 },
  ];

  it('names the page a stretch ended on', () => {
    expect(spanEndBefore(spans, 22)).toBe(21);
    expect(spanEndBefore(spans, 61)).toBe(60);
    // Inside one, the end is where you are — you have not passed anything.
    expect(spanEndBefore(spans, 10)).toBe(10);
    expect(spanEndBefore(spans, 1)).toBe(null);
  });

  it('names the stretch that comes next', () => {
    expect(nextSpanStart(spans, 22)).toBe(50);
    expect(nextSpanStart(spans, 61)).toBe(null);
  });
});

describe('remainingSplit', () => {
  const range = [{ from: 1, to: 10 }];

  it('puts everything ahead when nothing has been read', () => {
    expect(remainingSplit(range, new Set(), null)).toEqual({
      ahead: 10,
      skipped: 0,
      firstSkipped: null,
    });
  });

  /*
   * The reported case, in miniature: the bookmark six from the end, and the
   * count much larger than that because pages behind it were never opened.
   */
  it('separates what is ahead from what was skipped', () => {
    const covered = new Set([1, 2, 3, 5, 6, 7]);
    expect(remainingSplit(range, covered, 7)).toEqual({
      ahead: 3,
      skipped: 1,
      firstSkipped: 4,
    });
  });

  it('counts a page level with the bookmark as skipped, not ahead', () => {
    // Page 4 is the bookmark and is somehow uncovered — the bookmark was typed
    // rather than read into. It is behind the reader, so it is skipped.
    expect(remainingSplit(range, new Set([1, 2, 3]), 4)).toEqual({
      ahead: 6,
      skipped: 1,
      firstSkipped: 4,
    });
  });

  it('adds up to the same figure the bar prints', () => {
    const covered = new Set([1, 2, 4, 9]);
    const split = remainingSplit(range, covered, 9);
    expect(split.ahead + split.skipped).toBe(spansProgress(range, covered).remaining);
  });

  it('follows the ranges across a gap between them', () => {
    const spans = [
      { from: 1, to: 3 },
      { from: 8, to: 10 },
    ];
    // Pages 4-7 are not tracked at all, so they are neither ahead nor skipped.
    expect(remainingSplit(spans, new Set([1, 3, 8]), 8)).toEqual({
      ahead: 2,
      skipped: 1,
      firstSkipped: 2,
    });
  });
});

describe('revealAdvancesBookmark', () => {
  const range = [{ from: 50, to: 600 }];
  const none = { bookmarkPage: null, bookmarkSurah: null, bookmarkAyah: null };

  it('takes a first reveal anywhere in the range as the place', () => {
    expect(revealAdvancesBookmark(none, 531, { surah: 54, ayah: 51 }, range)).toBe(true);
  });

  it('moves forwards only, and on the same page only to a later ayah', () => {
    const at = { bookmarkPage: 531, bookmarkSurah: 54, bookmarkAyah: 51 };
    expect(revealAdvancesBookmark(at, 540, { surah: 55, ayah: 60 }, range)).toBe(true);
    expect(revealAdvancesBookmark(at, 60, { surah: 3, ayah: 90 }, range)).toBe(false);
    expect(revealAdvancesBookmark(at, 531, { surah: 55, ayah: 3 }, range)).toBe(true);
    expect(revealAdvancesBookmark(at, 531, { surah: 54, ayah: 50 }, range)).toBe(false);
    expect(revealAdvancesBookmark(at, 531, { surah: 54, ayah: 51 }, range)).toBe(false);
  });

  it('ignores a page outside the range', () => {
    expect(revealAdvancesBookmark(none, 10, { surah: 2, ayah: 62 }, range)).toBe(false);
  });

  it('moves back onto a page this round has not logged, as new ground', () => {
    const at = { bookmarkPage: 571, bookmarkSurah: 69, bookmarkAyah: 52 };
    expect(revealAdvancesBookmark(at, 60, { surah: 3, ayah: 90 }, range, true)).toBe(true);
    expect(revealAdvancesBookmark(at, 60, { surah: 3, ayah: 90 }, range, false)).toBe(false);
  });

  // The reported case: lines revealed deep in the range, nothing logged, and the
  // reader must reopen there rather than at the range's first page.
  it('makes the reader resume on the page the reveal stopped in', () => {
    const at = { bookmarkPage: 531, bookmarkSurah: 54, bookmarkAyah: 51 };
    expect(resumePoint(at, range, new Set())).toEqual({ page: 531, reason: 'continue' });
  });
});

describe('formatSpans', () => {
  const { formatSpans } = jest.requireActual('../bookmark') as typeof import('../bookmark');
  it('writes pages as runs, in order, once each', () => {
    expect(formatSpans([45, 22, 23, 24, 25, 50, 51, 23])).toBe('22–25, 45, 50–51');
    expect(formatSpans([7])).toBe('7');
    expect(formatSpans([])).toBe('');
  });
});
