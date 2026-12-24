import { addDays, daysBetween, parseDay, toDayStr } from '../dates';

describe('toDayStr', () => {
  it('formats from local date parts, not UTC', () => {
    // 23:30 local on the 5th must stay the 5th. toISOString() would roll this
    // forward to the 6th for anyone behind UTC, which is the bug being avoided.
    expect(toDayStr(new Date(2026, 4, 5, 23, 30))).toBe('2026-05-05');
    expect(toDayStr(new Date(2026, 4, 5, 0, 30))).toBe('2026-05-05');
  });

  it('zero-pads months and days', () => {
    expect(toDayStr(new Date(2026, 0, 1))).toBe('2026-01-01');
    expect(toDayStr(new Date(2026, 11, 31))).toBe('2026-12-31');
  });
});

describe('parseDay', () => {
  it('round-trips with toDayStr', () => {
    for (const s of ['2026-01-01', '2026-02-28', '2026-07-30', '2026-12-31']) {
      expect(toDayStr(parseDay(s))).toBe(s);
    }
  });
});

describe('daysBetween', () => {
  it('counts whole days forward and backward', () => {
    expect(daysBetween('2026-01-01', '2026-01-02')).toBe(1);
    expect(daysBetween('2026-01-01', '2026-01-01')).toBe(0);
    expect(daysBetween('2026-01-02', '2026-01-01')).toBe(-1);
  });

  it('crosses month and year ends', () => {
    expect(daysBetween('2026-01-31', '2026-02-01')).toBe(1);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });

  it('handles a leap day', () => {
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
  });

  it('survives a DST transition without drifting a day', () => {
    // Whatever the runner's timezone, a 30-day span must count 30 days.
    expect(daysBetween('2026-03-01', '2026-03-31')).toBe(30);
    expect(daysBetween('2026-10-15', '2026-11-14')).toBe(30);
  });
});

describe('addDays', () => {
  it('moves forward and backward', () => {
    expect(addDays('2026-01-01', 1)).toBe('2026-01-02');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2026-01-01', 0)).toBe('2026-01-01');
  });

  it('rolls over month ends', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('is the inverse of daysBetween', () => {
    for (const n of [1, 7, 30, 90, 365, -45]) {
      expect(daysBetween('2026-07-30', addDays('2026-07-30', n))).toBe(n);
    }
  });
});
