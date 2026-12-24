import { earnShare, earnsByLine, linesOf, measuredShare, pagesAndLines } from '../credit';
import { LINE, LINES_PER_PAGE } from '../target';
import { type DayStr } from '../dates';

const MON = '2026-09-07' as DayStr;
const TUE = '2026-09-08' as DayStr;

describe('earnsByLine', () => {
  it('is only for targets under a page', () => {
    expect(earnsByLine(0.2)).toBe(true);
    expect(earnsByLine(LINE)).toBe(true);
    expect(earnsByLine(0.99)).toBe(true);
    expect(earnsByLine(1)).toBe(false);
    expect(earnsByLine(3)).toBe(false);
  });

  it('is not the answer for a category with no target', () => {
    // No target means the ordinary rule — a page at a time — not an infinitely
    // small one that never finishes a page.
    expect(earnsByLine(0)).toBe(false);
  });
});

describe('earnShare', () => {
  it('earns the day’s share of a fresh page', () => {
    expect(earnShare(null, 0.2, MON)).toEqual({ earned: 0.2, added: 0.2, complete: false });
  });

  it('earns nothing twice in one day', () => {
    const first = earnShare(null, 0.2, MON);
    const again = earnShare({ earned: first.earned, day: MON }, 0.2, MON);
    expect(again).toEqual({ earned: 0.2, added: 0, complete: false });
  });

  it('earns again tomorrow', () => {
    expect(earnShare({ earned: 0.2, day: MON }, 0.2, TUE)).toEqual({
      earned: 0.4,
      added: 0.2,
      complete: false,
    });
  });

  it('completes the page on the day the shares add up', () => {
    let credit = { earned: 0, day: null as DayStr | null };
    let days = 0;
    for (let i = 0; i < 10; i += 1) {
      const day = `2026-09-0${i + 1}` as DayStr;
      const next = earnShare(credit, 0.2, day);
      days += 1;
      if (next.complete) break;
      credit = { earned: next.earned, day };
    }
    // Five days at a fifth of a page each.
    expect(days).toBe(5);
  });

  it('never earns more than a whole page', () => {
    const next = earnShare({ earned: 0.98, day: MON }, 0.2, TUE);
    expect(next.earned).toBe(1);
    expect(next.added).toBe(0.02);
    expect(next.complete).toBe(true);
  });

  it('finishes a page from a target of one line, in fifteen days', () => {
    let credit = { earned: 0, day: null as DayStr | null };
    let days = 0;
    for (let i = 0; i < 40; i += 1) {
      const day = `2026-10-${String(i + 1).padStart(2, '0')}` as DayStr;
      const next = earnShare(credit, LINE, day);
      days += 1;
      if (next.complete) break;
      credit = { earned: next.earned, day };
    }
    expect(days).toBe(LINES_PER_PAGE);
  });

  it('holds the credit to two decimals of a page', () => {
    // A third of a page is 0.33 stored and 0.33 read back — no float tail ever
    // reaches the column. See `roundTarget`.
    const next = earnShare({ earned: 0.33, day: MON }, 0.33, TUE);
    expect(next.earned).toBe(0.66);
  });
});

describe('linesOf', () => {
  it('says a credit in lines', () => {
    expect(linesOf(0.2)).toBe(3);
    expect(linesOf(0.4)).toBe(6);
    expect(linesOf(1)).toBe(LINES_PER_PAGE);
  });

  it('is nothing when nothing is earned', () => {
    expect(linesOf(0)).toBe(0);
  });

  it('never rounds a sitting down to no lines at all', () => {
    // A hundredth of a page is 0.15 of a line. "0 of 15 lines" after a sitting
    // reads as the app having failed.
    expect(linesOf(0.01)).toBe(1);
  });
});

describe('measuredShare', () => {
  it('is the lines actually uncovered, not the day’s rate', () => {
    expect(measuredShare(3)).toBe(0.2);
    expect(measuredShare(8)).toBe(roundedEighth());
  });

  it('is nothing before the first line comes off', () => {
    expect(measuredShare(0)).toBe(0);
    expect(measuredShare(-2)).toBe(0);
  });

  it('never reaches a whole page, however many lines are claimed', () => {
    // The fifteenth line is the done sheet's business — a credit row standing
    // at a whole page is a page read that nothing ever logs.
    expect(measuredShare(LINES_PER_PAGE)).toBeLessThan(1);
    expect(measuredShare(99)).toBe(measuredShare(LINES_PER_PAGE - 1));
  });

  it('reads back as the lines it was given', () => {
    for (let lines = 1; lines < LINES_PER_PAGE; lines += 1) {
      expect(linesOf(measuredShare(lines))).toBe(lines);
    }
  });
});

/** Eight fifteenths, to two decimals — the precision the column is held to. */
function roundedEighth(): number {
  return Number((8 / LINES_PER_PAGE).toFixed(2));
}

describe('pagesAndLines', () => {
  it('says 15.5 pages as fifteen pages and five lines', () => {
    expect(pagesAndLines(15 + 5 / LINES_PER_PAGE)).toEqual({ pages: 15, lines: 5 });
  });
  it('keeps lines under a page as lines', () => {
    expect(pagesAndLines(7 / LINES_PER_PAGE)).toEqual({ pages: 0, lines: 7 });
  });
  it('carries a full fifteen lines into a page', () => {
    expect(pagesAndLines(2 + 14.9 / LINES_PER_PAGE)).toEqual({ pages: 3, lines: 0 });
  });
  it('is nothing for nothing', () => {
    expect(pagesAndLines(0)).toEqual({ pages: 0, lines: 0 });
  });
});
