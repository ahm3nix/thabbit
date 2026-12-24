import { addDays, parseDay } from '../dates';
import {
  bandSpread,
  describeDuration,
  heatLevel,
  heatmapWeeks,
  medianSeconds,
  summarize,
} from '../stats';

const TODAY = '2026-07-30';

describe('heatmapWeeks', () => {
  it('returns whole weeks of seven days', () => {
    const grid = heatmapWeeks({ counts: [], today: TODAY, weeks: 10 });
    expect(grid).toHaveLength(10);
    grid.forEach((week) => expect(week).toHaveLength(7));
  });

  it('starts every row on a Saturday', () => {
    const grid = heatmapWeeks({ counts: [], today: TODAY, weeks: 8 });
    // getDay(): Saturday is 6.
    grid.forEach((week) => expect(parseDay(week[0].date).getDay()).toBe(6));
  });

  it('includes today in the last week', () => {
    const grid = heatmapWeeks({ counts: [], today: TODAY, weeks: 4 });
    expect(grid[grid.length - 1].map((c) => c.date)).toContain(TODAY);
  });

  it('marks days after today as out of range', () => {
    const grid = heatmapWeeks({ counts: [], today: TODAY, weeks: 4 });
    const cells = grid.flat();
    expect(cells.filter((c) => c.date === TODAY)[0].inRange).toBe(true);
    for (const c of cells) {
      if (c.date > TODAY) expect(c.inRange).toBe(false);
      else expect(c.inRange).toBe(true);
    }
  });

  it('places page counts on the right day', () => {
    const grid = heatmapWeeks({
      counts: [
        { date: TODAY, pages: 7 },
        { date: addDays(TODAY, -3), pages: 2 },
      ],
      today: TODAY,
      weeks: 4,
    });
    const cells = grid.flat();
    expect(cells.find((c) => c.date === TODAY)?.pages).toBe(7);
    expect(cells.find((c) => c.date === addDays(TODAY, -3))?.pages).toBe(2);
  });

  it('sums duplicate dates rather than dropping them', () => {
    const grid = heatmapWeeks({
      counts: [
        { date: TODAY, pages: 3 },
        { date: TODAY, pages: 4 },
      ],
      today: TODAY,
      weeks: 2,
    });
    expect(grid.flat().find((c) => c.date === TODAY)?.pages).toBe(7);
  });

  it('has no gaps or repeats across the whole grid', () => {
    const grid = heatmapWeeks({ counts: [], today: TODAY, weeks: 26 });
    const dates = grid.flat().map((c) => c.date);
    expect(new Set(dates).size).toBe(dates.length);
    for (let i = 1; i < dates.length; i++) {
      expect(addDays(dates[i - 1], 1)).toBe(dates[i]);
    }
  });
});

describe('heatLevel', () => {
  it('reserves level 0 for a day with nothing on it', () => {
    expect(heatLevel(0, 10, 6)).toBe(0);
    expect(heatLevel(-1, 10, 6)).toBe(0);
  });

  it('gives any work at least level 1', () => {
    expect(heatLevel(1, 100, 6)).toBe(1);
  });

  it('puts the busiest day at the top step', () => {
    expect(heatLevel(10, 10, 6)).toBe(5);
  });

  it('spreads levels across the range', () => {
    const levels = [1, 2, 4, 6, 8, 10].map((p) => heatLevel(p, 10, 6));
    expect(levels).toEqual([1, 1, 2, 3, 4, 5]);
    // Never decreasing as pages rise.
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i]).toBeGreaterThanOrEqual(levels[i - 1]);
    }
  });

  it('survives a zero maximum', () => {
    expect(heatLevel(0, 0, 6)).toBe(0);
  });
});

describe('summarize', () => {
  const counts = [
    { date: '2026-07-28', pages: 3 },
    { date: '2026-07-29', pages: 0 },
    { date: '2026-07-30', pages: 7 },
  ];

  it('totals only the days with work', () => {
    const s = summarize(counts, '2026-07-28', TODAY);
    expect(s.totalPages).toBe(10);
    expect(s.daysLogged).toBe(2);
  });

  it('separates per-active-day from per-calendar-day', () => {
    const s = summarize(counts, '2026-07-28', TODAY);
    expect(s.perActiveDay).toBeCloseTo(5);
    expect(s.perCalendarDay).toBeCloseTo(10 / 3);
  });

  it('finds the best day', () => {
    expect(summarize(counts, '2026-07-28', TODAY).bestDay).toEqual({
      date: '2026-07-30',
      pages: 7,
    });
  });

  it('handles no history at all', () => {
    const s = summarize([], '2026-07-28', TODAY);
    expect(s.totalPages).toBe(0);
    expect(s.daysLogged).toBe(0);
    expect(s.perActiveDay).toBe(0);
    expect(s.bestDay).toBeNull();
  });
});

describe('bandSpread', () => {
  it('counts each band and the unlogged pages', () => {
    const s = bandSpread([0, 0, 1, 4, null, null, null]);
    expect(s.counts).toEqual([2, 1, 0, 0, 1]);
    expect(s.unlogged).toBe(3);
    expect(s.total).toBe(7);
  });

  it('always reports five bands', () => {
    expect(bandSpread([]).counts).toHaveLength(5);
    expect(bandSpread([]).total).toBe(0);
  });

  it('accounts for every page exactly once', () => {
    const s = bandSpread([0, 1, 2, 3, 4, null]);
    expect(s.counts.reduce((a, b) => a + b, 0) + s.unlogged).toBe(s.total);
  });
});

describe('medianSeconds', () => {
  it('takes the middle value', () => {
    expect(medianSeconds([30, 90, 60])).toBe(60);
  });

  it('averages the middle pair on an even count', () => {
    expect(medianSeconds([30, 60, 80, 100])).toBe(70);
  });

  /**
   * The whole reason this is a median. A reader left open while its owner
   * answers the door carries twenty minutes; one such page in eleven moves a
   * mean from about a minute to nearly three, and the median does not move at
   * all.
   */
  it('is not dragged by a page somebody walked away from', () => {
    const ordinary = [50, 55, 60, 60, 62, 65, 70, 70, 75, 80];
    const withOutlier = [...ordinary, 20 * 60];
    expect(medianSeconds(withOutlier)).toBe(65);
    const mean = withOutlier.reduce((a, b) => a + b, 0) / withOutlier.length;
    expect(mean).toBeGreaterThan(150);
  });

  it('ignores the rows that carry no duration', () => {
    expect(medianSeconds([null, 60, null, 80])).toBe(70);
  });

  it('has no answer rather than zero for an empty list', () => {
    expect(medianSeconds([])).toBeNull();
    expect(medianSeconds([null, null])).toBeNull();
    // A zero or negative duration is not a short reading, it is a bad row.
    expect(medianSeconds([0, -5])).toBeNull();
  });
});

describe('describeDuration', () => {
  it('splits into minutes and seconds', () => {
    expect(describeDuration(200)).toEqual({ minutes: 3, seconds: 20 });
    expect(describeDuration(45)).toEqual({ minutes: 0, seconds: 45 });
  });

  it('drops the seconds once they stop mattering', () => {
    // "7 min 3 s" is precision nobody asked for about a median.
    expect(describeDuration(423)).toEqual({ minutes: 7, seconds: 0 });
    expect(describeDuration(299)).toEqual({ minutes: 4, seconds: 59 });
  });

  it('never goes negative', () => {
    expect(describeDuration(-10)).toEqual({ minutes: 0, seconds: 0 });
  });
});
