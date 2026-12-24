import {
  NARRATIONS,
  parseNarration,
  parseTasbih,
  periodFor,
  PHRASES,
  serializeTasbih,
  stepAt,
  tasbihOffer,
  totalOf,
} from '../tasbih';

describe('tasbih after salah', () => {
  it('597 is ninety-nine and the tahlil to complete the hundred; 596 ends on 34 takbir', () => {
    expect(totalOf('m597')).toBe(100);
    expect(NARRATIONS.m597.steps.map((s) => s.n)).toEqual([33, 33, 33, 1]);
    expect(totalOf('m596')).toBe(100);
    expect(NARRATIONS.m596.steps.map((s) => s.n)).toEqual([33, 33, 34]);
  });

  it('the tahlil is the bundled text of Muslim 597, letter for letter', () => {
    expect(PHRASES.tahlil.ar).toBe(
      'لاَ إِلَهَ إِلاَّ اللَّهُ وَحْدَهُ لاَ شَرِيكَ لَهُ لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَىْءٍ قَدِيرٌ',
    );
  });

  it('walks the phrases in the narration order', () => {
    expect(stepAt('m597', 0)).toMatchObject({ id: 'subhan', within: 0, done: false });
    expect(stepAt('m597', 33)).toMatchObject({ id: 'hamd', within: 0 });
    expect(stepAt('m597', 98)).toMatchObject({ id: 'takbir', within: 32 });
    expect(stepAt('m597', 99)).toMatchObject({ id: 'tahlil', within: 0, n: 1 });
    expect(stepAt('m597', 100)).toMatchObject({ id: 'tahlil', done: true });
    expect(stepAt('m596', 99)).toMatchObject({ id: 'takbir', within: 33, n: 34, done: false });
    expect(stepAt('m596', 100)).toMatchObject({ id: 'takbir', done: true });
  });

  it('a count belongs to one prayer: after the next one it reads as none', () => {
    const dhuhr = periodFor('2026-10-16', 'dhuhr');
    const row = serializeTasbih(dhuhr, 57);
    expect(parseTasbih(row, dhuhr, 'm597')).toBe(57);
    expect(parseTasbih(row, periodFor('2026-10-16', 'asr'), 'm597')).toBe(0);
    expect(parseTasbih(row, periodFor('2026-10-17', 'dhuhr'), 'm597')).toBe(0);
    expect(periodFor('2026-10-16', null)).toBe('2026-10-16:day');
  });

  it('a garbled or oversized row is harmless', () => {
    const p = periodFor('2026-10-16', 'isha');
    expect(parseTasbih(undefined, p, 'm597')).toBe(0);
    expect(parseTasbih('nonsense', p, 'm597')).toBe(0);
    expect(parseTasbih(`${p}|-3`, p, 'm597')).toBe(0);
    expect(parseTasbih(`${p}|4000`, p, 'm597')).toBe(100);
    expect(parseNarration('m596')).toBe('m596');
    expect(parseNarration('x')).toBe('m597');
  });

  it("Today offers it for the hour after a prayer's time, never at sunrise", () => {
    const at = (h: number, m = 0) => new Date(2026, 9, 16, h, m);
    const times = {
      fajr: at(5),
      sunrise: at(6, 30),
      dhuhr: at(12),
      asr: at(15, 30),
      maghrib: at(18),
      isha: at(19, 30),
    };
    expect(tasbihOffer(times, 'dhuhr', at(12, 20))).toBe('dhuhr');
    expect(tasbihOffer(times, 'dhuhr', at(13, 5))).toBeNull();
    expect(tasbihOffer(times, null, at(9))).toBeNull();
    expect(tasbihOffer(times, 'sunrise', at(6, 40))).toBeNull();
  });
});
