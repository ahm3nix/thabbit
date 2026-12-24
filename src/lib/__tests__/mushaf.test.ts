import {
  JUZ_START,
  TOTAL_PAGES,
  isValidPage,
  juzOfPage,
  pageInfo,
  pageLabel,
  pageRange,
  pagesOfJuz,
} from '../mushaf';

describe('juzOfPage', () => {
  it('handles the boundaries the prototype cared about', () => {
    expect(juzOfPage(1)).toBe(1);
    // Page 21 is the last page of juz 1; 22 is the first of juz 2.
    expect(juzOfPage(21)).toBe(1);
    expect(juzOfPage(22)).toBe(2);
    expect(juzOfPage(582)).toBe(30);
    expect(juzOfPage(604)).toBe(30);
  });

  it('puts the first page of every juz in that juz', () => {
    JUZ_START.forEach((start, i) => expect(juzOfPage(start)).toBe(i + 1));
  });

  it('puts the page before each juz start in the previous juz', () => {
    JUZ_START.slice(1).forEach((start, i) => expect(juzOfPage(start - 1)).toBe(i + 1));
  });

  it('clamps below page 1', () => {
    expect(juzOfPage(0)).toBe(1);
    expect(juzOfPage(-5)).toBe(1);
  });
});

describe('pagesOfJuz', () => {
  it('covers all 604 pages exactly once across the 30 juz', () => {
    const all = Array.from({ length: 30 }, (_, i) => pagesOfJuz(i + 1)).flat();
    expect(all).toHaveLength(TOTAL_PAGES);
    expect(new Set(all).size).toBe(TOTAL_PAGES);
    expect(Math.min(...all)).toBe(1);
    expect(Math.max(...all)).toBe(TOTAL_PAGES);
  });

  it('starts each juz at its JUZ_START page', () => {
    JUZ_START.forEach((start, i) => expect(pagesOfJuz(i + 1)[0]).toBe(start));
  });

  it('runs juz 30 to the end of the mushaf', () => {
    const last = pagesOfJuz(30);
    expect(last[0]).toBe(582);
    expect(last[last.length - 1]).toBe(TOTAL_PAGES);
  });

  it('agrees with juzOfPage for every page', () => {
    for (let j = 1; j <= 30; j++) {
      for (const p of pagesOfJuz(j)) expect(juzOfPage(p)).toBe(j);
    }
  });
});

describe('pageRange', () => {
  it('is inclusive', () => {
    expect(pageRange(10, 12)).toEqual([10, 11, 12]);
    expect(pageRange(7, 7)).toEqual([7]);
  });

  it('tolerates reversed ends', () => {
    expect(pageRange(12, 10)).toEqual([10, 11, 12]);
  });

  it('clamps to the mushaf', () => {
    expect(pageRange(0, 2)).toEqual([1, 2]);
    expect(pageRange(603, 900)).toEqual([603, 604]);
  });
});

describe('isValidPage', () => {
  it('accepts only whole pages in range', () => {
    expect(isValidPage(1)).toBe(true);
    expect(isValidPage(604)).toBe(true);
    expect(isValidPage(0)).toBe(false);
    expect(isValidPage(605)).toBe(false);
    expect(isValidPage(1.5)).toBe(false);
    expect(isValidPage(NaN)).toBe(false);
  });
});

describe('bundled page metadata', () => {
  it('has one row per page, in order', () => {
    for (const p of [1, 2, 300, 604]) expect(pageInfo(p)?.page).toBe(p);
  });

  it('agrees with juzOfPage on every page', () => {
    for (let p = 1; p <= TOTAL_PAGES; p++) expect(pageInfo(p)!.juz).toBe(juzOfPage(p));
  });

  it('records the juz span only where a boundary falls mid-page', () => {
    const spanned = [];
    for (let p = 1; p <= TOTAL_PAGES; p++) if (pageInfo(p)!.juzSpan) spanned.push(p);
    expect(spanned).toEqual([62, 121, 201, 502]);
  });

  it('covers all 114 surahs and hizb 1-60', () => {
    const surahs = new Set<number>();
    const hizbs = new Set<number>();
    for (let p = 1; p <= TOTAL_PAGES; p++) {
      const info = pageInfo(p)!;
      info.surahs.forEach((s) => surahs.add(s.id));
      hizbs.add(info.hizb);
    }
    expect(surahs.size).toBe(114);
    expect(hizbs.size).toBe(60);
  });

  it('labels a page with its surah and ayah range', () => {
    expect(pageLabel(442)).toBe('Ya-Sin 28-40');
    expect(pageLabel(1)).toBe('Al-Fatihah 1-7');
    // The final page carries three short surahs.
    expect(pageLabel(604)).toBe('Al-Ikhlas 1-4 · Al-Falaq 1-5 · An-Nas 1-6');
  });

  it('returns an empty label out of range so callers can fall back', () => {
    expect(pageLabel(0)).toBe('');
    expect(pageLabel(605)).toBe('');
  });
});
