import { IS_PUBLIC_EDITION } from '@/mushaf/edition';

import { JUZ_START, TOTAL_PAGES, juzOfPage } from '../mushaf';
import {
  AYAHS_PER_PAGE,
  ayahCount,
  ayahLabel,
  ayahSpan,
  ayahLabelAr,
  clampPage,
  isValidAyah,
  pageOfAyah,
  pageOfSurah,
  pagesOfSurahRange,
  primarySurah,
  readerHeading,
  SURAHS,
  SURAH_COUNT,
  surahEntry,
  surahPages,
  surahRangeOfPages,
} from '../mushafNav';

/**
 * These assert the surah index derived from assets/pages.json really describes
 * the 604-page Madani mushaf, using landmarks a hafiz would catch immediately.
 * If build-pages.mjs ever pulls a different layout, these fail rather than the
 * reader quietly jumping to the wrong page.
 */
describe('SURAHS', () => {
  it('finds every surah exactly once', () => {
    expect(SURAHS).toHaveLength(SURAH_COUNT);
    expect(new Set(SURAHS.map((s) => s.id)).size).toBe(SURAH_COUNT);
    expect(SURAHS.map((s) => s.id)).toEqual(SURAHS.map((_, i) => i + 1));
  });

  it('opens at the known landmark pages', () => {
    expect(pageOfSurah(1)).toBe(1); // Al-Fatiha
    expect(pageOfSurah(2)).toBe(2); // Al-Baqara
    expect(pageOfSurah(18)).toBe(293); // Al-Kahf
    expect(pageOfSurah(36)).toBe(440); // Ya-Sin
    expect(pageOfSurah(78)).toBe(582); // An-Naba, the start of juz 30
    expect(pageOfSurah(114)).toBe(604); // An-Nas
  });

  it('starts juz 30 and the last surah on the expected pages', () => {
    expect(pageOfSurah(78)).toBe(JUZ_START[29]);
    expect(juzOfPage(pageOfSurah(114))).toBe(30);
  });

  it('never points off the mushaf', () => {
    for (const s of SURAHS) {
      expect(s.page).toBeGreaterThanOrEqual(1);
      expect(s.page).toBeLessThanOrEqual(TOTAL_PAGES);
    }
  });

  it('opens surahs in non-decreasing page order', () => {
    for (let i = 1; i < SURAHS.length; i++) {
      expect(SURAHS[i].page).toBeGreaterThanOrEqual(SURAHS[i - 1].page);
    }
  });

  it('carries the Arabic name for the RTL side of the jump sheet', () => {
    expect(surahEntry(18)?.nameAr).toBe('الكهف');
  });

  it('has no entry for a nonexistent surah', () => {
    expect(surahEntry(0)).toBeUndefined();
    expect(surahEntry(115)).toBeUndefined();
    expect(pageOfSurah(115)).toBe(1);
  });
});

describe('surahPages', () => {
  it('spans a surah from its opening page to its last', () => {
    expect(surahPages(1)).toEqual({ from: 1, to: 1 }); // Al-Fatihah, one page
    expect(surahPages(2)).toEqual({ from: 2, to: 49 }); // Al-Baqarah, the longest
    expect(surahPages(114)).toEqual({ from: 604, to: 604 }); // An-Nas closes it
  });

  it('never runs backwards, and never leaves the mushaf', () => {
    for (let id = 1; id <= SURAH_COUNT; id++) {
      const span = surahPages(id)!;
      expect(span.from).toBeGreaterThanOrEqual(1);
      expect(span.to).toBeLessThanOrEqual(TOTAL_PAGES);
      expect(span.to).toBeGreaterThanOrEqual(span.from);
    }
  });

  it('agrees with the page of its own last ayah', () => {
    for (let id = 1; id <= SURAH_COUNT; id++) {
      expect(surahPages(id)!.to).toBe(pageOfAyah(id, ayahCount(id)));
    }
  });

  it('is undefined for something that is not a surah', () => {
    expect(surahPages(0)).toBeUndefined();
    expect(surahPages(115)).toBeUndefined();
  });
});

describe('pagesOfSurahRange', () => {
  it('covers everything from the first surah to the last', () => {
    // "Al-Fatihah to Yunus" — the whole of both ends included.
    expect(pagesOfSurahRange(1, 10)).toEqual({ fromPage: 1, toPage: surahPages(10)!.to });
    expect(pagesOfSurahRange(1, 114)).toEqual({ fromPage: 1, toPage: TOTAL_PAGES });
  });

  it('is one surah when both ends name the same one', () => {
    expect(pagesOfSurahRange(18, 18)).toEqual({ fromPage: 293, toPage: surahPages(18)!.to });
  });

  it('turns a backwards range round rather than refusing it', () => {
    expect(pagesOfSurahRange(10, 1)).toEqual(pagesOfSurahRange(1, 10));
  });

  it('is null when an end is not a surah', () => {
    expect(pagesOfSurahRange(1, 115)).toBeNull();
    expect(pagesOfSurahRange(0, 10)).toBeNull();
  });
});

describe('surahRangeOfPages', () => {
  it('round-trips to the same pages for every surah range', () => {
    for (let from = 1; from <= SURAH_COUNT; from++) {
      for (const to of [from, Math.min(SURAH_COUNT, from + 5), SURAH_COUNT]) {
        const pages = pagesOfSurahRange(from, to)!;
        const surahs = surahRangeOfPages(pages.fromPage, pages.toPage);
        expect(surahs).not.toBeNull();
        expect(pagesOfSurahRange(surahs!.fromSurah, surahs!.toSurah)).toEqual(pages);
      }
    }
  });

  it('names the same surahs back when the pages describe only one range', () => {
    expect(surahRangeOfPages(1, surahPages(10)!.to)).toEqual({ fromSurah: 1, toSurah: 10 });
    expect(surahRangeOfPages(293, surahPages(18)!.to)).toEqual({ fromSurah: 18, toSurah: 18 });
  });

  it('takes the widest reading where short surahs share a page', () => {
    // Pages 582-589 are equally "An-Naba to Al-Mutaffifin" and "...to
    // Al-Inshiqaq" — both surahs end on 589. Naming every surah the pages
    // actually contain is the reading that cannot mislead.
    // The public build's Madina print runs al-Inshiqaq on to 590, so there
    // 582-589 can only be "to Al-Mutaffifin".
    const pages = pagesOfSurahRange(78, 83)!;
    expect(surahRangeOfPages(pages.fromPage, pages.toPage)).toEqual({
      fromSurah: 78,
      toSurah: IS_PUBLIC_EDITION ? 83 : 84,
    });
  });

  it('says nothing for a range that cuts a surah in half', () => {
    // Page 3 is mid-Baqarah at both ends: no surah opens or closes there.
    expect(surahRangeOfPages(3, 4)).toBeNull();
  });

  it('says nothing for a range given backwards', () => {
    expect(surahRangeOfPages(TOTAL_PAGES, 1)).toBeNull();
  });
});

describe('primarySurah', () => {
  it('names the surah holding most of the page, not the one that opens on it', () => {
    // Page 293 closes Al-Isra (105-111) and then opens Al-Kahf (1-4), so the
    // page still reads as Al-Isra even though Al-Kahf begins here.
    expect(primarySurah(293)?.id).toBe(17);
  });

  it('picks the longest stretch on a page holding three short surahs', () => {
    // Page 604: Al-Ikhlas 1-4, Al-Falaq 1-5, An-Nas 1-6.
    expect(primarySurah(604)?.id).toBe(114);
  });

  it('is the only surah on a page well inside one', () => {
    expect(primarySurah(300)?.id).toBe(18);
  });

  it('is undefined off the mushaf', () => {
    expect(primarySurah(0)).toBeUndefined();
    expect(primarySurah(TOTAL_PAGES + 1)).toBeUndefined();
  });
});

describe('readerHeading', () => {
  it('reads as surah then juz', () => {
    // Juz 16 only starts at page 302, so page 300 is still juz 15.
    expect(readerHeading(300)).toBe('Al-Kahf · Juz 15');
  });

  it('is empty off the mushaf so the caller can fall back to the page number', () => {
    expect(readerHeading(TOTAL_PAGES + 1)).toBe('');
  });
});

describe('clampPage', () => {
  it('keeps valid pages untouched', () => {
    expect(clampPage(1)).toBe(1);
    expect(clampPage(300)).toBe(300);
    expect(clampPage(TOTAL_PAGES)).toBe(TOTAL_PAGES);
  });

  it('pulls out-of-range jumps back onto the mushaf', () => {
    expect(clampPage(0)).toBe(1);
    expect(clampPage(-5)).toBe(1);
    expect(clampPage(9999)).toBe(TOTAL_PAGES);
  });

  it('rounds a fractional page and survives junk', () => {
    expect(clampPage(12.4)).toBe(12);
    expect(clampPage(NaN)).toBe(1);
  });
});

describe('ayahCount', () => {
  it('knows the surahs everyone can check from memory', () => {
    expect(ayahCount(1)).toBe(7); // Al-Fatihah
    expect(ayahCount(2)).toBe(286); // Al-Baqarah
    expect(ayahCount(112)).toBe(4); // Al-Ikhlas
    expect(ayahCount(114)).toBe(6); // An-Nas
  });

  it('covers all 114 surahs and nothing else', () => {
    for (let id = 1; id <= SURAH_COUNT; id++) expect(ayahCount(id)).toBeGreaterThan(0);
    expect(ayahCount(0)).toBe(0);
    expect(ayahCount(115)).toBe(0);
  });

  it('totals the 6236 ayat of the mushaf', () => {
    let total = 0;
    for (let id = 1; id <= SURAH_COUNT; id++) total += ayahCount(id);
    expect(total).toBe(6236);
  });
});

describe('isValidAyah', () => {
  it('accepts the ends of a surah and rejects one past them', () => {
    expect(isValidAyah(2, 1)).toBe(true);
    expect(isValidAyah(2, 286)).toBe(true);
    expect(isValidAyah(2, 287)).toBe(false);
    expect(isValidAyah(2, 0)).toBe(false);
  });

  it('rejects junk rather than throwing, so a typed field can call it freely', () => {
    expect(isValidAyah(2, 1.5)).toBe(false);
    expect(isValidAyah(2, NaN)).toBe(false);
    expect(isValidAyah(999, 1)).toBe(false);
  });
});

describe('pageOfAyah', () => {
  it('resolves the openings every hafiz knows', () => {
    expect(pageOfAyah(1, 1)).toBe(1); // Al-Fatihah opens the mushaf
    expect(pageOfAyah(2, 1)).toBe(2); // Al-Baqarah starts on page 2
    expect(pageOfAyah(114, 6)).toBe(TOTAL_PAGES); // An-Nas closes it
  });

  it('agrees with pageOfSurah on every surah opening', () => {
    for (let id = 1; id <= SURAH_COUNT; id++) {
      expect(pageOfAyah(id, 1)).toBe(pageOfSurah(id));
    }
  });

  it('resolves every ayah of the mushaf to a real page', () => {
    for (let id = 1; id <= SURAH_COUNT; id++) {
      for (let a = 1; a <= ayahCount(id); a++) {
        const page = pageOfAyah(id, a);
        expect(page).toBeGreaterThanOrEqual(1);
        expect(page).toBeLessThanOrEqual(TOTAL_PAGES);
      }
    }
  });

  it('never goes backwards as you read forward through a surah', () => {
    for (let id = 1; id <= SURAH_COUNT; id++) {
      let prev = 0;
      for (let a = 1; a <= ayahCount(id); a++) {
        const page = pageOfAyah(id, a)!;
        expect(page).toBeGreaterThanOrEqual(prev);
        prev = page;
      }
    }
  });

  it('is undefined for an ayah that does not exist', () => {
    expect(pageOfAyah(1, 8)).toBeUndefined();
    expect(pageOfAyah(115, 1)).toBeUndefined();
  });
});

describe('ayahLabel', () => {
  it('reads the way the user would say it', () => {
    expect(ayahLabel(2, 142)).toBe('Al-Baqarah 142');
    expect(ayahLabelAr(2, 142)).toBe('البقرة ١٤٢');
  });

  it('is empty for an unknown surah so a card can fall back', () => {
    expect(ayahLabel(999, 1)).toBe('');
    expect(ayahLabelAr(999, 1)).toBe('');
  });
});

describe('ayahSpan', () => {
  it('counts both ends of a range inside one surah', () => {
    expect(ayahSpan(2, 1, 2, 286)).toBe(286);
    expect(ayahSpan(2, 141, 2, 141)).toBe(1);
  });

  it('crosses a surah boundary by walking ids, not pages', () => {
    // All of Al-Fatihah (7) plus the first ten of Al-Baqarah.
    expect(ayahSpan(1, 1, 2, 10)).toBe(17);
  });

  it('totals the whole mushaf', () => {
    let all = 0;
    for (const s of SURAHS) all += ayahCount(s.id);
    expect(ayahSpan(1, 1, 114, ayahCount(114))).toBe(all);
  });

  it('says nothing rather than guessing at a reference that is not real', () => {
    expect(ayahSpan(1, 8, 2, 1)).toBe(0);
    expect(ayahSpan(115, 1, 115, 2)).toBe(0);
  });

  it('says nothing for a range given backwards — the caller resolves that first', () => {
    expect(ayahSpan(2, 10, 2, 1)).toBe(0);
    expect(ayahSpan(3, 1, 2, 1)).toBe(0);
  });
});

describe('AYAHS_PER_PAGE', () => {
  /**
   * The bridge between the unit the app records in and the unit a lot of people
   * plan in. It is only ever used to restate a daily target — "two pages, about
   * twenty ayat" — so what matters is that it is the real mushaf-wide average
   * and not a number somebody typed.
   */
  it('is the mushaf’s own average, around ten', () => {
    expect(AYAHS_PER_PAGE).toBeGreaterThan(9);
    expect(AYAHS_PER_PAGE).toBeLessThan(11);
  });

  it('is every ayah in the mushaf divided by every page', () => {
    let ayahs = 0;
    for (const s of SURAHS) ayahs += ayahCount(s.id);
    expect(AYAHS_PER_PAGE).toBeCloseTo(ayahs / TOTAL_PAGES, 10);
  });
});
