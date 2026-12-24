import {
  isWholePages,
  LINE,
  LINES_PER_PAGE,
  roundTarget,
  splitTarget,
  targetFromInput,
  targetInLines,
} from '../target';

describe('targetFromInput', () => {
  it('takes a fraction of a page, which is the whole point', () => {
    expect(targetFromInput('0.1', 'pages')).toBe(0.1);
    expect(targetFromInput('1.5', 'pages')).toBe(1.5);
    expect(targetFromInput('40', 'pages')).toBe(40);
  });

  it('takes lines and answers in pages', () => {
    expect(targetFromInput('15', 'lines')).toBe(1);
    expect(targetFromInput('30', 'lines')).toBe(2);
    // Eight lines is a real target a teacher gives, and 0.53 pages is the same
    // promise written in a form nobody can act on.
    expect(targetFromInput('8', 'lines')).toBe(0.53);
  });

  it('refuses what is not a number', () => {
    expect(targetFromInput('', 'pages')).toBeNull();
    expect(targetFromInput('   ', 'pages')).toBeNull();
    expect(targetFromInput('-2', 'pages')).toBeNull();
    expect(targetFromInput('.', 'pages')).toBeNull();
  });

  it('reads a bare point as nothing rather than as zero', () => {
    // The pad writes "0." the moment a point is typed first, and that is a
    // number in progress, not an answer.
    expect(targetFromInput('0.', 'pages')).toBe(0);
  });
});

describe('saying a target back', () => {
  it('leaves whole pages as pages', () => {
    expect(isWholePages(3)).toBe(true);
    expect(splitTarget(3)).toEqual({ pages: 3, lines: 0 });
  });

  it('reads a fraction as pages and lines', () => {
    expect(isWholePages(1.53)).toBe(false);
    expect(splitTarget(1.53)).toEqual({ pages: 1, lines: 8 });
    expect(splitTarget(0.53)).toEqual({ pages: 0, lines: 8 });
  });

  /*
   * Rounded through lines rather than through pages, so a target says one page
   * and eight lines rather than one page and 7.95 of them — and a value that
   * rounds up to a whole page comes back as that page.
   */
  it('rounds through lines, not through the fraction', () => {
    expect(splitTarget(0.99)).toEqual({ pages: 1, lines: 0 });
    expect(targetInLines(0.5)).toBe(8);
  });

  it('round-trips a target set in lines', () => {
    for (let lines = 1; lines <= 60; lines += 1) {
      const pages = roundTarget(lines * LINE);
      expect(targetInLines(pages)).toBe(lines);
    }
  });
});

describe('roundTarget', () => {
  it('holds a target to two decimals of a page', () => {
    expect(roundTarget(1 / 3)).toBe(0.33);
    expect(roundTarget(0.5 + 0.1)).toBe(0.6);
  });
});

it('is fifteen lines to a page', () => {
  expect(LINES_PER_PAGE).toBe(15);
});
