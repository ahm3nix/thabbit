import { bookTotal, chaptersOf } from '../hadith';
import {
  advances,
  boardItems,
  boardRows,
  categoriesCovering,
  dwellMs,
  hadithKeeping,
  lastReadDates,
  placeKey,
  progress,
  readEffect,
  resumePoint,
  rowKey,
  rowOf,
  sequence,
  spanForChapters,
  wholeBook,
} from '../hadithTrack';

const read = (...ps: [string, number][]) => new Set(ps.map(([book, ord]) => placeKey({ book, ord })));

describe('hadith spans', () => {
  it('covers a whole book from its first hadith to its last', () => {
    expect(wholeBook('nawawi')).toEqual({ book: 'nawawi', fromOrd: 1, toOrd: 42 });
    expect(wholeBook('bukhari')).toEqual({ book: 'bukhari', fromOrd: 1, toOrd: 7589 });
  });

  it('turns chapters into the positions they hold', () => {
    // Revelation is 1–7, Belief 8–58.
    expect(spanForChapters('bukhari', 1, 2)).toEqual({ book: 'bukhari', fromOrd: 1, toOrd: 58 });
    expect(spanForChapters('bukhari', 2, 2)).toEqual({ book: 'bukhari', fromOrd: 8, toOrd: 58 });
    expect(spanForChapters('bukhari', 2, 1)).toEqual({ book: 'bukhari', fromOrd: 1, toOrd: 58 });
    expect(spanForChapters('bukhari', 1, 99999)).toBeNull();
  });

  it('ends the last chapter on the book\'s last hadith', () => {
    for (const book of ['bukhari', 'muslim', 'malik'] as const) {
      const list = chaptersOf(book);
      const s = spanForChapters(book, list[0].ch, list[list.length - 1].ch);
      expect(s).toEqual(wholeBook(book));
    }
  });

  it('names every category whose spans hold a hadith', () => {
    const spans = [
      { categoryId: 1, book: 'bukhari', fromOrd: 1, toOrd: 7589 },
      { categoryId: 2, book: 'bukhari', fromOrd: 8, toOrd: 58 },
      { categoryId: 2, book: 'muslim', fromOrd: 1, toOrd: 10 },
      { categoryId: 3, book: 'nawawi', fromOrd: 1, toOrd: 42 },
    ];
    expect(categoriesCovering(spans, { book: 'bukhari', ord: 20 }).sort()).toEqual([1, 2]);
    expect(categoriesCovering(spans, { book: 'bukhari', ord: 59 })).toEqual([1]);
    expect(categoriesCovering(spans, { book: 'muslim', ord: 11 })).toEqual([]);
  });

  it('counts a hadith in overlapping spans once', () => {
    const spans = [
      { book: 'bukhari', fromOrd: 1, toOrd: 10 },
      { book: 'bukhari', fromOrd: 5, toOrd: 12 },
    ];
    expect(sequence(spans)).toHaveLength(12);
    expect(progress(spans, read(['bukhari', 6], ['bukhari', 99]))).toEqual({ done: 1, total: 12 });
  });
});

describe('where Continue opens', () => {
  const spans = [
    { book: 'muslim', fromOrd: 1, toOrd: 5 },
    { book: 'bukhari', fromOrd: 1, toOrd: 3 },
  ];

  it('starts at the beginning', () => {
    expect(resumePoint(spans, read(), null)).toEqual({ book: 'muslim', ord: 1 });
  });

  it('goes forwards from the bookmark before going back to a gap', () => {
    const r = read(['muslim', 1], ['muslim', 3], ['muslim', 4]);
    expect(resumePoint(spans, r, { book: 'muslim', ord: 4 })).toEqual({ book: 'muslim', ord: 5 });
  });

  it('crosses into the next span in order', () => {
    const r = read(['muslim', 1], ['muslim', 2], ['muslim', 3], ['muslim', 4], ['muslim', 5]);
    expect(resumePoint(spans, r, { book: 'muslim', ord: 5 })).toEqual({ book: 'bukhari', ord: 1 });
  });

  it('goes back to the earliest gap when nothing is ahead', () => {
    const r = read(['muslim', 1], ['muslim', 3], ['muslim', 4], ['muslim', 5], ['bukhari', 1], ['bukhari', 2], ['bukhari', 3]);
    expect(resumePoint(spans, r, { book: 'bukhari', ord: 3 })).toEqual({ book: 'muslim', ord: 2 });
  });

  it('is null once everything is read', () => {
    const all = new Set(sequence(spans).map(placeKey));
    expect(resumePoint(spans, all, { book: 'bukhari', ord: 3 })).toBeNull();
  });

  it('starts over when the bookmark has fallen outside edited spans', () => {
    expect(resumePoint(spans, read(['muslim', 1]), { book: 'nasai', ord: 9 })).toEqual({ book: 'muslim', ord: 2 });
  });
});

describe('the bookmark', () => {
  const spans = [
    { book: 'muslim', fromOrd: 1, toOrd: 5 },
    { book: 'bukhari', fromOrd: 1, toOrd: 3 },
  ];

  it('only moves forwards, in reading order', () => {
    expect(advances(spans, null, { book: 'muslim', ord: 3 })).toBe(true);
    expect(advances(spans, { book: 'muslim', ord: 3 }, { book: 'muslim', ord: 4 })).toBe(true);
    expect(advances(spans, { book: 'muslim', ord: 3 }, { book: 'muslim', ord: 2 })).toBe(false);
    expect(advances(spans, { book: 'muslim', ord: 5 }, { book: 'bukhari', ord: 1 })).toBe(true);
    expect(advances(spans, { book: 'bukhari', ord: 1 }, { book: 'muslim', ord: 5 })).toBe(false);
  });

  it('moves back onto a hadith never read before — a stray read ahead does not pin it', () => {
    expect(advances(spans, { book: 'bukhari', ord: 3 }, { book: 'muslim', ord: 2 }, true)).toBe(true);
    expect(advances(spans, { book: 'muslim', ord: 3 }, { book: 'muslim', ord: 3 }, true)).toBe(false);
  });

  it('never lands outside the spans', () => {
    expect(advances(spans, null, { book: 'muslim', ord: 6 })).toBe(false);
  });

  it('is replaced when it was left outside edited spans', () => {
    expect(advances(spans, { book: 'nasai', ord: 9 }, { book: 'muslim', ord: 1 })).toBe(true);
  });
});

describe('dwell', () => {
  it('is 4 to 15 seconds, by length', () => {
    expect(dwellMs(0)).toBe(4000);
    expect(dwellMs(100)).toBe(4000);
    expect(dwellMs(400)).toBe(8000);
    expect(dwellMs(5000)).toBe(15000);
  });
});

describe('the daily target', () => {
  it('counts each hadith on the day it was read', () => {
    const k = hadithKeeping({
      dates: ['2026-10-20', '2026-10-20', '2026-10-20', '2026-10-22'],
      today: '2026-10-22',
      target: 3,
      from: '2026-10-20',
      remaining: 100,
    })!;
    // Owed 6 by yesterday, 4 read — today's one pays down the old debt, as a
    // Qur'an page does: 2 behind, and 1 of today's 3 done.
    expect(k.behind).toBe(2);
    expect(k.todayDone).toBe(1);
    expect(k.todayLeft).toBe(2);
  });

  it('owes nothing past the end of the spans', () => {
    const k = hadithKeeping({ dates: [], today: '2026-10-22', target: 5, from: '2026-10-20', remaining: 2 })!;
    expect(k.behind).toBe(2);
    expect(k.todayLeft).toBe(2);
  });

  it('is null with no target', () => {
    expect(hadithKeeping({ dates: [], today: '2026-10-22', target: 0, from: '2026-10-20', remaining: 9 })).toBeNull();
  });
});

describe('boardRows', () => {
  it('lays a whole book out chapter by chapter, every hadith once, in order', () => {
    const rows = boardRows([wholeBook('bukhari')]);
    expect(rows.length).toBe(chaptersOf('bukhari').length);
    expect(rows[0].fromOrd).toBe(1);
    expect(rows[rows.length - 1].toOrd).toBe(bookTotal('bukhari'));
    for (let i = 1; i < rows.length; i++) expect(rows[i].fromOrd).toBe(rows[i - 1].toOrd + 1);
  });

  it('clips the chapters at a span’s ends', () => {
    const c = chaptersOf('muslim')[2];
    const rows = boardRows([{ book: 'muslim', fromOrd: c.start + 1, toOrd: c.start + 1 }]);
    expect(rows).toEqual([{ book: 'muslim', ch: c.ch, fromOrd: c.start + 1, toOrd: c.start + 1 }]);
  });

  it('draws an-Nawawi as one row, after whatever comes before it', () => {
    const rows = boardRows([{ book: 'nawawi', fromOrd: 1, toOrd: 42 }]);
    expect(rows).toEqual([{ book: 'nawawi', ch: null, fromOrd: 1, toOrd: 42 }]);
  });
});

describe('boardItems', () => {
  const rows = [
    { book: 'nawawi', ch: null, fromOrd: 1, toOrd: 42 },
    { book: 'bukhari', ch: 1, fromOrd: 1, toOrd: 7 },
    { book: 'bukhari', ch: 2, fromOrd: 8, toOrd: 58 },
  ];
  const read = new Set(['nawawi:1', 'nawawi:2', 'bukhari:3', 'bukhari:9']);

  it('folds chapters by default, keeping their counts and the book total', () => {
    const items = boardItems(rows, read, new Set(), new Set());
    expect(items.map((i) => i.kind)).toEqual(['book', 'row', 'book', 'row', 'row']);
    expect(items[0]).toMatchObject({ book: 'nawawi', done: 2, total: 42 });
    expect(items[1]).toMatchObject({ open: true }); // an-Nawawi has nothing to fold
    expect(items[2]).toMatchObject({ book: 'bukhari', done: 2, total: 58 });
    expect(items[3]).toMatchObject({ done: 1, open: false });
  });

  it('opens a chapter asked for, and hides a closed book’s rows but not its count', () => {
    const items = boardItems(rows, read, new Set(['nawawi']), new Set([rowKey(rows[2])]));
    expect(items.map((i) => i.kind)).toEqual(['book', 'book', 'row', 'row']);
    expect(items[0]).toMatchObject({ open: false, done: 2 });
    expect(items[3]).toMatchObject({ open: true, done: 1 });
  });

  it('finds the row holding a place', () => {
    expect(rowOf(rows, { book: 'bukhari', ord: 9 })).toBe(rows[2]);
    expect(rowOf(rows, null)).toBeNull();
  });
});

describe('reading a hadith again', () => {
  it('is new the first time, again on a later day, and nothing more the same day', () => {
    expect(readEffect([], '2026-11-03')).toBe('first');
    expect(readEffect(['2026-11-01'], '2026-11-03')).toBe('again');
    expect(readEffect(['2026-11-01', '2026-11-03'], '2026-11-03')).toBe('already-today');
  });

  it('remembers the latest day, in whatever order the rows come', () => {
    const rows = [
      { book: 'muslim', ord: 5, date: '2026-11-03' },
      { book: 'muslim', ord: 5, date: '2026-11-01' },
      { book: 'bukhari', ord: 1, date: '2026-10-30' },
    ];
    expect(lastReadDates(rows).get('muslim:5')).toBe('2026-11-03');
    expect(lastReadDates(rows).get('bukhari:1')).toBe('2026-10-30');
  });

  it('counts each hadith once towards overall progress', () => {
    const rows = [
      { book: 'muslim', ord: 5, date: '2026-11-01' },
      { book: 'muslim', ord: 5, date: '2026-11-03' },
    ];
    const read = new Set(rows.map(placeKey));
    expect(progress([{ book: 'muslim', fromOrd: 1, toOrd: 10 }], read)).toEqual({ done: 1, total: 10 });
  });
});
