import { dayAt, msUntilDayTurns, type FajrOf } from '../dayStart';

/** Fajr at 05:00 every day. */
const fajrAt5: FajrOf = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 5, 0, 0, 0);
};

describe('dayAt', () => {
  it('turns at midnight without a place', () => {
    expect(dayAt(new Date(2026, 9, 24, 1, 0), null)).toBe('2026-10-24');
  });

  it('keeps the night with the day before it until Fajr', () => {
    expect(dayAt(new Date(2026, 9, 24, 0, 30), fajrAt5)).toBe('2026-10-23');
    expect(dayAt(new Date(2026, 9, 24, 4, 59), fajrAt5)).toBe('2026-10-23');
  });

  it('is the new day from Fajr on, and stays it past Isha', () => {
    expect(dayAt(new Date(2026, 9, 24, 5, 0), fajrAt5)).toBe('2026-10-24');
    expect(dayAt(new Date(2026, 9, 24, 23, 59), fajrAt5)).toBe('2026-10-24');
  });

  it('crosses a month end', () => {
    expect(dayAt(new Date(2026, 10, 1, 2, 0), fajrAt5)).toBe('2026-10-31');
  });

  it('falls back to midnight when no Fajr can be worked out', () => {
    expect(dayAt(new Date(2026, 9, 24, 2, 0), () => new Date(NaN))).toBe('2026-10-24');
  });
});

describe('msUntilDayTurns', () => {
  it('reaches just past the next midnight without a place', () => {
    expect(msUntilDayTurns(new Date(2026, 9, 24, 23, 0), null)).toBe(60 * 60_000 + 1000);
  });

  it('reaches just past tonight’s Fajr when it is still ahead', () => {
    expect(msUntilDayTurns(new Date(2026, 9, 24, 3, 0), fajrAt5)).toBe(2 * 60 * 60_000 + 1000);
  });

  it('reaches tomorrow’s Fajr once today’s has passed', () => {
    expect(msUntilDayTurns(new Date(2026, 9, 24, 22, 0), fajrAt5)).toBe(7 * 60 * 60_000 + 1000);
  });
});
