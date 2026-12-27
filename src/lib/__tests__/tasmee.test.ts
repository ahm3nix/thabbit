import {
  TASMEE_LINES,
  coverOn,
  coverTop,
  hideLast,
  isFinished,
  lineBand,
  markSlip,
  nextLine,
  reveal,
  slippedLines,
  startTasmee,
  suggestedRating,
  totalSlips,
} from '@/lib/tasmee';

describe('coverTop', () => {
  it('covers the whole text block before anything is revealed', () => {
    // Not the very top of the image: the running head and the surah band stay
    // visible, because you have to know what you are being asked to recite.
    const top = coverTop(200, 0);
    expect(top).toBeGreaterThan(0.02);
    expect(top).toBeLessThan(0.09);
  });

  it('reaches the foot of the text when every line is revealed', () => {
    expect(coverTop(200, TASMEE_LINES)).toBeGreaterThan(0.85);
    // Below the last line: the scans' colour key, or the drawn page's number.
    expect(coverTop(200, TASMEE_LINES)).toBeLessThan(0.96);
  });

  it('moves down the page, line by line, never backwards', () => {
    for (let page of [3, 50, 200, 400, 604]) {
      const tops = Array.from({ length: TASMEE_LINES + 1 }, (_, n) => coverTop(page, n));
      for (let i = 1; i < tops.length; i++) {
        expect(tops[i]).toBeGreaterThan(tops[i - 1]);
      }
    }
  });

  it('falls back to an even split on the ornamental opening spread', () => {
    // Pages 1 and 2 have no fifteen lines to measure. The steps must still be
    // even and monotonic rather than collapsing to zero.
    for (const page of [1, 2]) {
      const a = coverTop(page, 5);
      const b = coverTop(page, 10);
      const c = coverTop(page, 15);
      expect(b - a).toBeCloseTo(c - b, 5);
    }
  });

  it('clamps a count outside the page', () => {
    expect(coverTop(200, -3)).toBe(coverTop(200, 0));
    expect(coverTop(200, 99)).toBe(coverTop(200, TASMEE_LINES));
  });
});

describe('lineBand', () => {
  it('is the strip between two cuts', () => {
    const band = lineBand(200, 3);
    expect(band).not.toBeNull();
    expect(band!.top).toBe(coverTop(200, 2));
    expect(band!.bottom).toBe(coverTop(200, 3));
  });

  it('has nothing outside the fifteen', () => {
    expect(lineBand(200, 0)).toBeNull();
    expect(lineBand(200, 16)).toBeNull();
  });
});

describe('the reveal', () => {
  it('starts covered, with nothing marked', () => {
    const s = startTasmee(42);
    expect(s.revealed).toBe(0);
    expect(totalSlips(s)).toBe(0);
    expect(nextLine(s)).toBe(1);
    expect(isFinished(s)).toBe(false);
  });

  it('finishes after fifteen', () => {
    let s = startTasmee(42);
    for (let i = 0; i < TASMEE_LINES; i++) s = reveal(s);
    expect(isFinished(s)).toBe(true);
    expect(nextLine(s)).toBeNull();
    expect(reveal(s)).toBe(s);
  });

  it('puts a line back, and its slips with it', () => {
    // A tap that came too early must not leave "I got that wrong" standing
    // against a line the user has decided they had not seen yet.
    let s = reveal(startTasmee(42));
    s = markSlip(s);
    expect(totalSlips(s)).toBe(1);
    s = hideLast(s);
    expect(s.revealed).toBe(0);
    expect(totalSlips(s)).toBe(0);
  });

  it('will not hide what was never shown', () => {
    const s = startTasmee(42);
    expect(hideLast(s)).toBe(s);
  });

  it('marks the line just revealed, not the one coming', () => {
    let s = reveal(reveal(startTasmee(42)));
    s = markSlip(s);
    expect(slippedLines(s)).toEqual([2]);
  });

  it('ignores a slip before anything is uncovered', () => {
    const s = startTasmee(42);
    expect(markSlip(s)).toBe(s);
  });

  it('lets one line be missed more than once', () => {
    let s = markSlip(markSlip(reveal(startTasmee(42))));
    expect(totalSlips(s)).toBe(2);
    expect(slippedLines(s)).toEqual([1]);
  });

  it('never mutates the state handed to it', () => {
    const s = startTasmee(42);
    const before = [...s.slips];
    markSlip(reveal(s));
    expect(s.slips).toEqual(before);
    expect(s.revealed).toBe(0);
  });
});

describe('suggestedRating', () => {
  it('is strong for a clean page', () => {
    let s = startTasmee(42);
    for (let i = 0; i < TASMEE_LINES; i++) s = reveal(s);
    expect(suggestedRating(s)).toBe(3);
  });

  it('is okay for one or two slips', () => {
    let s = markSlip(reveal(startTasmee(42)));
    expect(suggestedRating(s)).toBe(2);
    s = markSlip(reveal(s));
    expect(suggestedRating(s)).toBe(2);
  });

  it('is weak from three', () => {
    let s = markSlip(reveal(startTasmee(42)));
    s = markSlip(reveal(s));
    s = markSlip(reveal(s));
    expect(suggestedRating(s)).toBe(1);
  });
});

describe('startTasmee resuming', () => {
  it('picks up at the lines already read', () => {
    expect(startTasmee(50, 5).revealed).toBe(5);
  });
  it('never starts at a whole page', () => {
    expect(startTasmee(50, 20).revealed).toBe(TASMEE_LINES - 1);
  });
  it('starts covered by default', () => {
    expect(startTasmee(50).revealed).toBe(0);
  });
});

describe('coverOn', () => {
  const at = (page: number, revealed: number) => startTasmee(page, revealed);

  it('covers nothing when nothing is being recited', () => {
    expect(coverOn(50, [50], null)).toBeNull();
  });

  it('puts the cover at the last line revealed on the recited page', () => {
    expect(coverOn(50, [50], at(50, 4))).toBe(coverTop(50, 4));
  });

  it('has the pages either side covered before a swipe brings them in', () => {
    expect(coverOn(51, [50], at(50, 4))).toBe(coverTop(51, 0));
    expect(coverOn(49, [50], at(50, 4))).toBe(coverTop(49, 0));
  });

  it('in a spread, covers the leaf to come and leaves the one behind open', () => {
    expect(coverOn(374, [373, 374], at(373, 15 - 1))).toBe(coverTop(374, 0));
    expect(coverOn(373, [373, 374], at(374, 2))).toBeNull();
  });

  it('keeps a page just turned to covered until the recitation moves onto it', () => {
    expect(coverOn(375, [375, 376], at(374, 14))).toBe(coverTop(375, 0));
    expect(coverOn(376, [375, 376], at(374, 14))).toBe(coverTop(376, 0));
  });
});
