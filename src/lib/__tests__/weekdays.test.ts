import { formatDays, isOnDay, nextOnDay, parseDays } from '../weekdays';

describe('weekdays', () => {
  it('reads nothing, or all seven, as every day', () => {
    expect(parseDays(null)).toBeNull();
    expect(parseDays('')).toBeNull();
    expect(parseDays('0,1,2,3,4,5,6')).toBeNull();
  });

  it('sorts, de-duplicates and drops what is not a day', () => {
    expect(parseDays('5,0,5,9,x')).toEqual([0, 5]);
  });

  it('writes every day as null', () => {
    expect(formatDays([5])).toBe('5');
    expect(formatDays([5, 0])).toBe('0,5');
    expect(formatDays([])).toBeNull();
    expect(formatDays(null)).toBeNull();
  });

  it('knows a Friday when it sees one', () => {
    // 2026-10-23 is a Friday, the 24th a Saturday.
    expect(isOnDay([5], '2026-10-23')).toBe(true);
    expect(isOnDay([5], '2026-10-24')).toBe(false);
    expect(isOnDay(null, '2026-10-24')).toBe(true);
  });

  it('finds the next of its days, today included', () => {
    expect(nextOnDay([5], '2026-10-24')).toBe('2026-10-30');
    expect(nextOnDay([5], '2026-10-23')).toBe('2026-10-23');
    expect(nextOnDay(null, '2026-10-24')).toBe('2026-10-24');
  });
});
