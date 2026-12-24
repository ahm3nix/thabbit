import { translate } from '../i18n';
import { TOTAL_JUZ, TOTAL_PAGES, pagesOfJuz } from '../mushaf';
import { pageOfAyah, surahPages } from '../mushafNav';
import {
  coversWholeMushaf,
  describeRange,
  describeRanges,
  isWholeMushaf,
  juzRangeOfPages,
  pagesOf,
  resolveRange,
  spansOf,
  wholeSurahs,
  type TrackedRange,
} from '../range';

/**
 * A category's stored range, defaulting to pages 5-9 with nothing said in ayahs.
 *
 * Deliberately not 1-21: that is juz 1 exactly, and `describeRange` would say so
 * — which is right, and would make "says pages otherwise" test nothing.
 */
const tracked = (over: Partial<TrackedRange> = {}): TrackedRange => ({
  fromPage: 5,
  toPage: 9,
  fromSurah: null,
  fromAyah: null,
  toSurah: null,
  toAyah: null,
  ...over,
});

describe('resolveRange — pages', () => {
  it('takes a range as typed', () => {
    expect(resolveRange({ mode: 'pages', from: 1, to: 21 })).toMatchObject({
      fromPage: 1,
      toPage: 21,
    });
  });

  it('puts a backwards range the right way round', () => {
    expect(resolveRange({ mode: 'pages', from: 21, to: 1 })).toMatchObject({
      fromPage: 1,
      toPage: 21,
    });
  });

  it('pulls an over-long range onto the mushaf', () => {
    expect(resolveRange({ mode: 'pages', from: 0, to: 9999 })).toMatchObject({
      fromPage: 1,
      toPage: TOTAL_PAGES,
    });
  });

  it('leaves the ayah columns empty, because none were given', () => {
    expect(resolveRange({ mode: 'pages', from: 5, to: 9 })).toMatchObject({
      fromSurah: null,
      fromAyah: null,
      toSurah: null,
      toAyah: null,
    });
  });

  it('refuses nonsense rather than inventing a range', () => {
    expect(resolveRange({ mode: 'pages', from: NaN, to: 10 })).toBeNull();
  });
});

describe('resolveRange — ayahs', () => {
  it('resolves both ends to their pages', () => {
    const r = resolveRange({ mode: 'ayahs', fromSurah: 2, fromAyah: 1, toSurah: 2, toAyah: 141 })!;
    expect(r.fromPage).toBe(pageOfAyah(2, 1));
    expect(r.toPage).toBe(pageOfAyah(2, 141));
  });

  it('keeps the ayahs the user typed, for the card to say back', () => {
    expect(
      resolveRange({ mode: 'ayahs', fromSurah: 2, fromAyah: 1, toSurah: 2, toAyah: 141 }),
    ).toMatchObject({ fromSurah: 2, fromAyah: 1, toSurah: 2, toAyah: 141 });
  });

  // Typed backwards, the pages swap — and the ayah ends have to swap with them,
  // or the card would read "2:141 → 2:1" over a range that runs the other way.
  it('swaps the ayah ends along with the pages', () => {
    expect(
      resolveRange({ mode: 'ayahs', fromSurah: 2, fromAyah: 141, toSurah: 2, toAyah: 1 }),
    ).toMatchObject({ fromSurah: 2, fromAyah: 1, toSurah: 2, toAyah: 141 });
  });

  it('handles a single-ayah range', () => {
    const r = resolveRange({ mode: 'ayahs', fromSurah: 1, fromAyah: 1, toSurah: 1, toAyah: 1 })!;
    expect(r.fromPage).toBe(1);
    expect(r.toPage).toBe(1);
  });

  it('refuses an ayah that does not exist', () => {
    expect(
      resolveRange({ mode: 'ayahs', fromSurah: 1, fromAyah: 8, toSurah: 2, toAyah: 1 }),
    ).toBeNull();
    expect(
      resolveRange({ mode: 'ayahs', fromSurah: 115, fromAyah: 1, toSurah: 2, toAyah: 1 }),
    ).toBeNull();
  });
});

describe('resolveRange — surahs', () => {
  it('covers both named surahs whole', () => {
    const r = resolveRange({ mode: 'surahs', fromSurah: 1, toSurah: 10 })!;
    expect(r.fromPage).toBe(1);
    expect(r.toPage).toBe(surahPages(10)!.to);
  });

  it('agrees with the same range spelled out as ayahs', () => {
    expect(resolveRange({ mode: 'surahs', fromSurah: 2, toSurah: 3 })).toEqual(
      resolveRange({ mode: 'ayahs', fromSurah: 2, fromAyah: 1, toSurah: 3, toAyah: 200 }),
    );
  });

  it('turns a backwards range round rather than resolving to nothing', () => {
    expect(resolveRange({ mode: 'surahs', fromSurah: 10, toSurah: 1 })).toEqual(
      resolveRange({ mode: 'surahs', fromSurah: 1, toSurah: 10 }),
    );
  });

  it('is the whole mushaf from the first surah to the last', () => {
    const r = resolveRange({ mode: 'surahs', fromSurah: 1, toSurah: 114 })!;
    expect(r.fromPage).toBe(1);
    expect(r.toPage).toBe(TOTAL_PAGES);
  });

  it('refuses a surah that does not exist', () => {
    expect(resolveRange({ mode: 'surahs', fromSurah: 0, toSurah: 10 })).toBeNull();
    expect(resolveRange({ mode: 'surahs', fromSurah: 1, toSurah: 115 })).toBeNull();
  });
});

describe('resolveRange — juz', () => {
  it('covers the whole of both named juz', () => {
    const r = resolveRange({ mode: 'juz', fromJuz: 1, toJuz: 3 })!;
    expect(r.fromPage).toBe(pagesOfJuz(1)[0]);
    expect(r.toPage).toBe(pagesOfJuz(3).at(-1));
  });

  it('turns a backwards span round', () => {
    expect(resolveRange({ mode: 'juz', fromJuz: 3, toJuz: 1 })).toEqual(
      resolveRange({ mode: 'juz', fromJuz: 1, toJuz: 3 }),
    );
  });

  // The reason a juz range needs no columns of its own: the pages carry it.
  it('stores nothing in the ayah columns, and is recognised back out of the pages', () => {
    const r = resolveRange({ mode: 'juz', fromJuz: 5, toJuz: 7 })!;
    expect(r.fromSurah).toBeNull();
    expect(juzRangeOfPages(r.fromPage, r.toPage)).toEqual({ fromJuz: 5, toJuz: 7 });
  });

  it('is the whole mushaf from the first juz to the last', () => {
    const r = resolveRange({ mode: 'juz', fromJuz: 1, toJuz: TOTAL_JUZ })!;
    expect(r.fromPage).toBe(1);
    expect(r.toPage).toBe(TOTAL_PAGES);
  });

  it('refuses a juz that does not exist', () => {
    expect(resolveRange({ mode: 'juz', fromJuz: 0, toJuz: 3 })).toBeNull();
    expect(resolveRange({ mode: 'juz', fromJuz: 1, toJuz: 31 })).toBeNull();
    expect(resolveRange({ mode: 'juz', fromJuz: 1.5, toJuz: 3 })).toBeNull();
  });
});

describe('juzRangeOfPages', () => {
  it('recognises every single juz', () => {
    for (let juz = 1; juz <= TOTAL_JUZ; juz++) {
      const pages = pagesOfJuz(juz);
      expect(juzRangeOfPages(pages[0], pages.at(-1)!)).toEqual({ fromJuz: juz, toJuz: juz });
    }
  });

  it('says nothing for a range that stops mid-juz', () => {
    const pages = pagesOfJuz(1);
    expect(juzRangeOfPages(pages[0], pages[3])).toBeNull();
  });
});

describe('wholeSurahs', () => {
  it('recognises a run of whole surahs', () => {
    expect(
      wholeSurahs(tracked({ fromSurah: 1, fromAyah: 1, toSurah: 2, toAyah: 286 })),
    ).toEqual({ fromSurah: 1, toSurah: 2 });
  });

  it('says nothing when either end cuts a surah', () => {
    expect(
      wholeSurahs(tracked({ fromSurah: 1, fromAyah: 2, toSurah: 2, toAyah: 286 })),
    ).toBeNull();
    expect(
      wholeSurahs(tracked({ fromSurah: 1, fromAyah: 1, toSurah: 2, toAyah: 285 })),
    ).toBeNull();
  });

  it('says nothing for a range entered as pages', () => {
    expect(wholeSurahs(tracked())).toBeNull();
  });
});

describe('pagesOf and isWholeMushaf', () => {
  it('reads 1 to 604 written out as the same thing', () => {
    expect(isWholeMushaf(tracked({ fromPage: 1, toPage: TOTAL_PAGES }))).toBe(true);
  });

  it('is not the whole mushaf when either end is short of it', () => {
    expect(isWholeMushaf(tracked({ fromPage: 2, toPage: TOTAL_PAGES }))).toBe(false);
    expect(isWholeMushaf(tracked())).toBe(false);
  });
});

/**
 * `describeRange` takes a translator now, so these read it through the English
 * catalogue — which means they guard the wording as well as the branch that
 * picks it.
 */
const say = (range: TrackedRange) => describeRange(range, (k, v) => translate('en', k, v));

describe('describeRange', () => {
  it('says the ayahs back when the range was entered as ayahs', () => {
    const text = say(
      tracked({ fromSurah: 2, fromAyah: 1, toSurah: 2, toAyah: 141 }),
    );
    expect(text).toContain('→');
    expect(text).toMatch(/Baqarah/);
  });

  it('says the surahs when the ayah ends cover whole ones', () => {
    expect(
      say(
        tracked({
          fromPage: 1,
          toPage: 49,
          fromSurah: 1,
          fromAyah: 1,
          toSurah: 2,
          toAyah: 286,
        }),
      ),
    ).toBe('Al-Fatihah → Al-Baqarah');
  });

  it('names one surah on its own', () => {
    expect(
      say(
        tracked({
          fromPage: 2,
          toPage: 49,
          fromSurah: 2,
          fromAyah: 1,
          toSurah: 2,
          toAyah: 286,
        }),
      ),
    ).toBe('All of Al-Baqarah');
  });

  it('names a juz span when the pages line up with one, and nothing was typed', () => {
    const thirty = pagesOfJuz(30);
    expect(say(tracked({ fromPage: thirty[0], toPage: thirty.at(-1)! }))).toBe('Juz 30');
    expect(
      say(tracked({ fromPage: pagesOfJuz(1)[0], toPage: pagesOfJuz(3).at(-1)! })),
    ).toBe('Juz 1 → 3');
  });

  it('says pages otherwise', () => {
    expect(say(tracked())).toBe('Page 5 → 9');
  });

  it('names the whole mushaf rather than reciting its page numbers', () => {
    expect(say(tracked({ fromPage: 1, toPage: TOTAL_PAGES }))).toBe('The whole mushaf');
  });
});

/**
 * A category holds as many ranges as it needs, and having none is not the same
 * as having one that happens to be small — it is how "the whole mushaf" is
 * stored.
 */
describe('spansOf', () => {
  it('reads no ranges as the whole mushaf', () => {
    expect(spansOf([])).toEqual([{ from: 1, to: TOTAL_PAGES }]);
    expect(coversWholeMushaf([])).toBe(true);
  });

  it('hands back each range as its own span, in the order given', () => {
    expect(
      spansOf([tracked({ fromPage: 582, toPage: 604 }), tracked({ fromPage: 2, toPage: 49 })]),
    ).toEqual([
      { from: 582, to: 604 },
      { from: 2, to: 49 },
    ]);
  });

  it('knows ranges that add up to the whole mushaf', () => {
    expect(
      coversWholeMushaf([
        tracked({ fromPage: 1, toPage: 300 }),
        tracked({ fromPage: 301, toPage: TOTAL_PAGES }),
      ]),
    ).toBe(true);
    expect(coversWholeMushaf([tracked({ fromPage: 2, toPage: TOTAL_PAGES })])).toBe(false);
  });
});

describe('describeRanges', () => {
  const sayAll = (ranges: TrackedRange[]) =>
    describeRanges(ranges, (k, v) => translate('en', k, v));

  /**
   * The point of the whole feature, in one assertion: three separate pieces of
   * the mushaf stay three, and each is still named the way it was given. The
   * old columns could only have said "page 2 → 604", which is 597 pages the
   * user never asked to revise.
   */
  it('lists every range rather than spanning the first to the last', () => {
    const thirty = pagesOfJuz(30);
    const text = sayAll([
      tracked({ fromPage: 2, toPage: 49, fromSurah: 2, fromAyah: 1, toSurah: 2, toAyah: 286 }),
      tracked({ fromPage: 377, toPage: 404 }),
      tracked({ fromPage: thirty[0], toPage: thirty.at(-1)! }),
    ]);
    expect(text).toBe('All of Al-Baqarah · Page 377 → 404 · Juz 30');
  });

  it('says the whole mushaf when there are none', () => {
    expect(sayAll([])).toBe('The whole mushaf');
  });
});
