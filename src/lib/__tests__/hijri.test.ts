import { addDays } from '../dates';
import { HIJRI_MONTHS, HIJRI_MONTHS_AR, formatHijri, hijriOf, parseHijriOffset, tabularHijri } from '../hijri';

describe('month names', () => {
  it('has twelve in both scripts', () => {
    expect(HIJRI_MONTHS).toHaveLength(12);
    expect(HIJRI_MONTHS_AR).toHaveLength(12);
  });
});

describe('tabularHijri', () => {
  it('produces a valid date for every day across a decade', () => {
    let day = '2020-01-01';
    for (let i = 0; i < 3653; i++) {
      const h = tabularHijri(day);
      expect(h.month).toBeGreaterThanOrEqual(1);
      expect(h.month).toBeLessThanOrEqual(12);
      expect(h.day).toBeGreaterThanOrEqual(1);
      expect(h.day).toBeLessThanOrEqual(30);
      expect(h.year).toBeGreaterThan(1400);
      day = addDays(day, 1);
    }
  });

  it('advances exactly one hijri day per gregorian day', () => {
    let day = '2026-01-01';
    let prev = tabularHijri(day);
    for (let i = 0; i < 400; i++) {
      day = addDays(day, 1);
      const next = tabularHijri(day);
      const rolledMonth = next.day === 1 && prev.day >= 29;
      expect(rolledMonth || next.day === prev.day + 1).toBe(true);
      prev = next;
    }
  });

  it('lands in 1447-1448 for mid-2026', () => {
    // 2026-07-30 falls in the second half of 1447 / start of 1448.
    const h = tabularHijri('2026-07-30');
    expect(h.year).toBeGreaterThanOrEqual(1447);
    expect(h.year).toBeLessThanOrEqual(1448);
  });
});

describe('hijriOf', () => {
  it('agrees with the arithmetic calendar to within a couple of days', () => {
    // Node has full ICU, so this compares the Umm al-Qura path against the
    // fallback. They use different month-start rules, so a small gap is
    // expected and anything larger means one of them is wrong.
    let day = '2024-01-01';
    for (let i = 0; i < 900; i++) {
      const icu = hijriOf(day);
      const tab = tabularHijri(day);
      const absoluteDays = (h: { year: number; month: number; day: number }) =>
        h.year * 354.367 + (h.month - 1) * 29.53 + h.day;
      expect(Math.abs(absoluteDays(icu) - absoluteDays(tab))).toBeLessThan(3);
      day = addDays(day, 1);
    }
  });

  it('is stable for a given day', () => {
    expect(hijriOf('2026-07-30')).toEqual(hijriOf('2026-07-30'));
  });
});

describe('formatHijri', () => {
  it('reads as a date', () => {
    expect(formatHijri({ year: 1447, month: 9, day: 1 })).toBe('1 Ramadan 1447');
    expect(formatHijri({ year: 1448, month: 1, day: 10 })).toBe('10 Muharram 1448');
  });
});

describe('the moon-sighting adjustment', () => {
  it('is the date of a day earlier or later', () => {
    expect(hijriOf('2026-10-10', -1)).toEqual(hijriOf('2026-10-09'));
    expect(hijriOf('2026-10-10', 2)).toEqual(hijriOf('2026-10-12'));
  });

  it('carries across the end of a month', () => {
    // Find a first of the month, then step back from it.
    let day = '2026-10-01';
    for (let i = 0; i < 31 && hijriOf(day).day !== 1; i += 1) {
      day = new Date(Date.UTC(2026, 9, 1 + i + 1)).toISOString().slice(0, 10);
    }
    const first = hijriOf(day);
    expect(first.day).toBe(1);
    const back = hijriOf(day, -1);
    expect(back.month).toBe(first.month === 1 ? 12 : first.month - 1);
    expect(back.day).toBeGreaterThanOrEqual(29);
  });

  it('reads back only what it can mean', () => {
    expect(parseHijriOffset('-1')).toBe(-1);
    expect(parseHijriOffset('2')).toBe(2);
    for (const v of [undefined, '', '3', '-5', '0.5', 'x']) expect(parseHijriOffset(v)).toBe(0);
  });
});
