import { linesTakenBack } from '../lineClear';
import { LINE, roundTarget } from '../target';

const lines = (n: number) => roundTarget(n * LINE);
/** Back to whole lines, as the app reads a credit — stored figures round to hundredths. */
const asLines = (pages: number) => Math.round(pages / LINE);

describe('linesTakenBack', () => {
  it('takes lines back off the latest day first', () => {
    // 9 lines on the page, 4 of them from its last day; down to 7.
    const r = linesTakenBack({ earned: lines(9), dayLines: lines(4) }, 7);
    expect(asLines(r.earned)).toBe(7);
    expect(asLines(r.fromDay)).toBe(2);
    expect(asLines(r.dayLines)).toBe(2);
  });

  it('never takes more from the day than the day added', () => {
    const r = linesTakenBack({ earned: lines(9), dayLines: lines(2) }, 3);
    expect(asLines(r.earned)).toBe(3);
    expect(asLines(r.fromDay)).toBe(2);
    expect(r.dayLines).toBe(0);
  });

  it('clears the page to nothing', () => {
    expect(linesTakenBack({ earned: lines(5), dayLines: lines(5) }, 0)).toEqual({ earned: 0, dayLines: 0, fromDay: lines(5) });
  });

  it('does nothing when asked for as many lines or more', () => {
    const c = { earned: lines(5), dayLines: lines(1) };
    expect(linesTakenBack(c, 5)).toEqual({ ...c, fromDay: 0 });
    expect(linesTakenBack(c, 9)).toEqual({ ...c, fromDay: 0 });
  });
});
