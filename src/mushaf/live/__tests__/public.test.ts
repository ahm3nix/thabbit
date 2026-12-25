import PUBLIC_PAGES from '../../../../assets/pages.json';
import { ayahAt, ayahThroughLine, lineAt } from '../../ayahAt';
import { lineCutsOf } from '../../lines.gen';
import { LIVE_META, LIVE_PAGES, linesOf } from '../layout';

/**
 * The public build's page table and line lookups, checked against the layout
 * they are all derived from.
 */
describe('public build page table', () => {
  it('lists, page by page, exactly the ayahs the drawn page holds', () => {
    const wrong: number[] = [];
    LIVE_PAGES.forEach((lines, pi) => {
      const seen = new Map<number, [number, number]>();
      for (const l of lines) {
        if (l.type !== 'text') continue;
        for (const w of l.words) {
          if (w.marker) continue;
          const r = seen.get(w.s);
          seen.set(w.s, r ? [r[0], w.a] : [w.a, w.a]);
        }
      }
      const row = PUBLIC_PAGES[pi];
      const ok =
        row.page === pi + 1 &&
        row.surahs.length === seen.size &&
        row.surahs.every((s) => {
          const r = seen.get(s.id);
          return r && r[0] === s.from && r[1] === s.to;
        });
      if (!ok) wrong.push(pi + 1);
    });
    expect(wrong).toEqual([]);
  });
});

describe('public build lines', () => {
  it('has 16 rising cuts on every page, inside the page', () => {
    for (let p = 1; p <= 604; p++) {
      const cuts = lineCutsOf(p)!;
      expect(cuts).toHaveLength(16);
      for (let i = 1; i < 16; i++) expect(cuts[i]).toBeGreaterThan(cuts[i - 1]);
      expect(cuts[0]).toBeGreaterThan(0);
      expect(cuts[15]).toBeLessThan(1);
    }
  });

  it('finds each line from the middle of its band', () => {
    for (const p of [3, 255, 604]) {
      const cuts = lineCutsOf(p)!;
      for (let n = 1; n <= 15; n++) expect(lineAt(p, (cuts[n - 1] + cuts[n]) / 2)).toBe(n);
    }
  });

  it('reaches the page’s last ayah when every line is uncovered', () => {
    for (let p = 1; p <= 604; p++) {
      const last = LIVE_META[p - 1].last;
      expect(ayahThroughLine(p, 15)).toEqual({ surah: last.s, ayah: last.a });
    }
  });

  it('opens the ayah of the word under the finger, before the page is drawn', () => {
    // Page 3, first line, right-hand end: 2:6. Last line, left-hand end: 2:16.
    const { top, pitch } = linesOf(2);
    expect(ayahAt(3, 0.97, top + pitch / 2)).toEqual({ surah: 2, ayah: 6 });
    expect(ayahAt(3, 0.03, top + 14.5 * pitch)).toEqual({ surah: 2, ayah: 16 });
  });
});

describe('sideways pages', () => {
  // 2026-12-24: the moving sky beside each leaf kept the UI thread 90% busy and the app froze.
  it('has nothing animated beside the page', () => {
    const { readFileSync } = jest.requireActual('fs');
    const src = readFileSync(`${process.cwd()}/src/ui/MushafPage.public.tsx`, 'utf8');
    expect(src).not.toMatch(/HeroSky|reanimated|useLoop/);
  });
});
