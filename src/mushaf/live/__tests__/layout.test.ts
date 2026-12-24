import { JUZ_START } from '@/lib/mushaf';
import { ayahCountOf } from '@/quran/text';

import { AYAH_COUNT, juzOfAyah, LIVE_META, LIVE_PAGES, PAGE_COUNT, SURA_NAME } from '../layout';

/**
 * The live mushaf is only as right as its word → ayah walk: a slip there puts
 * every tap, cover and log after it on the wrong ayah. So the walk is checked
 * against the app's own Tanzil text, surah by surah.
 */
describe('live Madina layout', () => {
  it('has 604 pages of at most 15 lines', () => {
    expect(LIVE_PAGES).toHaveLength(PAGE_COUNT);
    for (const lines of LIVE_PAGES) expect(lines.length).toBeLessThanOrEqual(15);
  });

  it('opens all 114 surahs, each with the ayah count Tanzil has', () => {
    expect(SURA_NAME.filter(Boolean)).toHaveLength(114);
    const wrong: string[] = [];
    for (let s = 1; s <= 114; s++) {
      if (AYAH_COUNT[s] !== ayahCountOf(s)) wrong.push(`${s}: ${AYAH_COUNT[s]} vs ${ayahCountOf(s)}`);
    }
    expect(wrong).toEqual([]);
  });

  it('closes 6,236 ayahs, each exactly once and in order', () => {
    const markers = LIVE_PAGES.flat().flatMap((l) => (l.type === 'text' ? l.words.filter((w) => w.marker) : []));
    expect(markers).toHaveLength(6236);
    let prev = { s: 1, a: 0 };
    for (const m of markers) {
      expect(m.s === prev.s ? m.a === prev.a + 1 : m.s === prev.s + 1 && m.a === 1).toBe(true);
      prev = m;
    }
  });

  it('starts and ends where the mushaf does', () => {
    expect(LIVE_META[0].first).toMatchObject({ s: 1, a: 1 });
    expect(LIVE_META[603].last).toMatchObject({ s: 114, a: 6 });
    // Page 2 opens al-Baqarah; page 3 is 2:6.
    expect(LIVE_META[1].first).toMatchObject({ s: 2, a: 1 });
    expect(LIVE_META[2].first).toMatchObject({ s: 2, a: 6 });
  });

  it('puts every juz start on the page the app already has for it', () => {
    // A juz can begin mid-page (4 opens at 3:93), so look for the page that holds it.
    for (let j = 1; j <= 30; j++) {
      const page = LIVE_META.findIndex((m) => juzOfAyah(m.last.s, m.last.a) >= j) + 1;
      expect(page).toBe(JUZ_START[j - 1]);
    }
  });

  it('finds a bismillah line for every surah but al-Fatihah and at-Tawbah', () => {
    expect(LIVE_PAGES.flat().filter((l) => l.type === 'bism')).toHaveLength(112);
  });

  it('sets the opening pair as the bismillah column', () => {
    // Al-Fatihah's is its first ayah, a text line; al-Baqarah's stands alone.
    const fatihah = LIVE_PAGES[0][1];
    const baqarah = LIVE_PAGES[1][1];
    expect(fatihah.type === 'text' && fatihah.bism).toBe(true);
    expect(baqarah.type === 'bism' && baqarah.opening).toBe(true);
  });
});
