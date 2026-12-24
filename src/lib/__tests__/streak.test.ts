import { addDays } from '../dates';
import { currentStreak, longestStreak } from '../streak';

const TODAY = '2026-07-30';

describe('currentStreak', () => {
  it('is zero with no history', () => {
    expect(currentStreak([], TODAY)).toBe(0);
  });

  it('counts today plus the run behind it', () => {
    const days = [TODAY, addDays(TODAY, -1), addDays(TODAY, -2)];
    expect(currentStreak(days, TODAY)).toBe(3);
  });

  it('survives today not being logged yet', () => {
    // It's still early — the streak shouldn't read as broken until a whole
    // empty day has passed.
    const days = [addDays(TODAY, -1), addDays(TODAY, -2)];
    expect(currentStreak(days, TODAY)).toBe(2);
  });

  it('breaks once a full day is missed', () => {
    const days = [addDays(TODAY, -2), addDays(TODAY, -3)];
    expect(currentStreak(days, TODAY)).toBe(0);
  });

  it('ignores older runs behind a gap', () => {
    const days = [TODAY, addDays(TODAY, -1), addDays(TODAY, -5), addDays(TODAY, -6)];
    expect(currentStreak(days, TODAY)).toBe(2);
  });

  it('counts a single day', () => {
    expect(currentStreak([TODAY], TODAY)).toBe(1);
  });

  it('is unaffected by duplicate days', () => {
    expect(currentStreak([TODAY, TODAY, addDays(TODAY, -1)], TODAY)).toBe(2);
  });

  it('crosses a month boundary', () => {
    const days = ['2026-08-01', '2026-07-31', '2026-07-30'];
    expect(currentStreak(days, '2026-08-01')).toBe(3);
  });
});

describe('longestStreak', () => {
  it('is zero with no history', () => {
    expect(longestStreak([])).toBe(0);
  });

  it('finds the best run anywhere in the history', () => {
    const days = [
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
      '2026-02-01',
      '2026-02-02',
    ];
    expect(longestStreak(days)).toBe(4);
  });

  it('handles unsorted input', () => {
    expect(longestStreak(['2026-01-03', '2026-01-01', '2026-01-02'])).toBe(3);
  });

  it('is 1 when nothing is consecutive', () => {
    expect(longestStreak(['2026-01-01', '2026-03-01', '2026-06-01'])).toBe(1);
  });
});
