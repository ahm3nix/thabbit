import { type DayStr } from '@/lib/dates';
import {
  hotspots,
  slipLines,
  needsRevising,
  pageStrength,
  strengthByPage,
  summariseStrength,
  type ScheduleRow,
} from '@/lib/strength';
import { DUE_AT, dueDateFrom } from '@/lib/srs';

const TODAY = '2026-09-11' as DayStr;

/** A schedule row whose due date follows from its half-life, as the app's do. */
function row(page: number, lastDate: string, halfLife: number, lapses = 0): ScheduleRow {
  return {
    page,
    lastDate: lastDate as DayStr,
    halfLife,
    lapses,
    dueDate: dueDateFrom(lastDate as DayStr, halfLife),
  };
}

describe('pageStrength', () => {
  it('is full strength on the day it was read', () => {
    const s = pageStrength(row(10, TODAY, 10), TODAY);
    expect(s.strength).toBe(1);
    expect(s.band).toBe(0);
    expect(s.daysSince).toBe(0);
    expect(s.due).toBe(false);
  });

  it('halves after one half-life', () => {
    const s = pageStrength(row(10, '2026-09-01', 10), TODAY);
    expect(s.strength).toBeCloseTo(0.5, 5);
  });

  it('counts a page read in the future as read today rather than going above 1', () => {
    // Reachable through the developer clock, and a strength above 1 would fall
    // off the top of the five-band ramp.
    const s = pageStrength(row(10, '2026-09-20', 10), TODAY);
    expect(s.strength).toBe(1);
    expect(s.daysSince).toBe(0);
  });

  it('is due once decay reaches the scheduler’s own threshold', () => {
    const fresh = pageStrength(row(10, TODAY, 4), TODAY);
    expect(fresh.due).toBe(false);
    const stale = pageStrength(row(10, '2026-08-01', 4), TODAY);
    expect(stale.due).toBe(true);
    expect(stale.strength).toBeLessThan(DUE_AT);
  });
});

describe('strengthByPage', () => {
  it('keys every row by its page', () => {
    const map = strengthByPage([row(1, TODAY, 5), row(300, TODAY, 5)], TODAY);
    expect([...map.keys()].sort((a, b) => a - b)).toEqual([1, 300]);
  });
});

describe('needsRevising', () => {
  it('leaves out pages that are not due yet, however low their half-life', () => {
    const out = needsRevising({ rows: [row(5, TODAY, 2)], today: TODAY });
    expect(out).toEqual([]);
  });

  it('puts the weakest first', () => {
    const out = needsRevising({
      rows: [row(1, '2026-09-05', 4), row(2, '2026-06-01', 4), row(3, '2026-08-20', 4)],
      today: TODAY,
    });
    expect(out.map((p) => p.page)).toEqual([2, 3, 1]);
  });

  it('breaks a tie by how long it has been, then by page', () => {
    // Same half-life and same day read: identical strength, so the page number
    // is what decides — never the order the database handed rows back in.
    const out = needsRevising({
      rows: [row(9, '2026-07-01', 3), row(4, '2026-07-01', 3)],
      today: TODAY,
    });
    expect(out.map((p) => p.page)).toEqual([4, 9]);
  });

  it('honours a range, so another juz’s pages are never suggested', () => {
    const out = needsRevising({
      rows: [row(1, '2026-06-01', 3), row(590, '2026-06-01', 3)],
      today: TODAY,
      inRange: (p) => p >= 582,
    });
    expect(out.map((p) => p.page)).toEqual([590]);
  });

  it('caps the list', () => {
    const rows = Array.from({ length: 40 }, (_, i) => row(i + 1, '2026-01-01', 3));
    expect(needsRevising({ rows, today: TODAY, limit: 5 })).toHaveLength(5);
  });
});

describe('summariseStrength', () => {
  it('counts pages with no history as unread rather than as weakest', () => {
    // The distinction the wall turns on: a page you have never read is not a
    // page you have forgotten.
    const byPage = strengthByPage([row(1, TODAY, 10)], TODAY);
    const out = summariseStrength({ pages: [1, 2, 3], byPage });
    expect(out.unread).toBe(2);
    expect(out.bands[0]).toBe(1);
    expect(out.total).toBe(3);
  });

  it('counts the due ones', () => {
    const byPage = strengthByPage([row(1, '2026-01-01', 3), row(2, TODAY, 3)], TODAY);
    const out = summariseStrength({ pages: [1, 2], byPage });
    expect(out.due).toBe(1);
  });
});

describe('hotspots', () => {
  const rows = [
    { page: 5, mistakes: 0, lastDate: TODAY },
    { page: 12, mistakes: 3, lastDate: TODAY },
    { page: 40, mistakes: 7, lastDate: '2026-05-02' as DayStr },
  ];

  it('drops pages you have never slipped on', () => {
    expect(hotspots(rows).map((h) => h.page)).toEqual([40, 12]);
  });

  it('caps the list', () => {
    expect(hotspots(rows, 1)).toHaveLength(1);
  });

  it('says which lines, once each and in order', () => {
    const [h] = hotspots([{ page: 476, mistakes: 3, lastDate: TODAY, lines: '7,3,7' }]);
    expect(h.lines).toEqual([3, 7]);
    expect(slipLines(null)).toEqual([]);
    expect(slipLines('0,16,x')).toEqual([]);
  });
});
