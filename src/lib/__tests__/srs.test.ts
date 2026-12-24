import { addDays, daysBetween } from '../dates';
import {
  DUE_AT,
  MAX_HALF_LIFE,
  MIN_HALF_LIFE,
  applyReview,
  dueDateFrom,
  isDue,
  nextHalfLife,
  replaySchedule,
  strengthBand,
  strengthOf,
  type PageSchedule,
  type Rating,
} from '../srs';

const START = '2026-01-01';

describe('strengthOf', () => {
  it('is 1 on the day of review', () => {
    expect(strengthOf(START, 10, START)).toBe(1);
  });

  it('halves after exactly one half-life', () => {
    expect(strengthOf(START, 10, addDays(START, 10))).toBeCloseTo(0.5, 10);
    expect(strengthOf(START, 10, addDays(START, 20))).toBeCloseTo(0.25, 10);
    expect(strengthOf(START, 3, addDays(START, 3))).toBeCloseTo(0.5, 10);
  });

  it('decays monotonically and never goes negative', () => {
    let prev = Infinity;
    for (let d = 0; d <= 365; d++) {
      const s = strengthOf(START, 7, addDays(START, d));
      expect(s).toBeLessThanOrEqual(prev);
      expect(s).toBeGreaterThan(0);
      prev = s;
    }
  });

  it('treats a future last-review date as same-day rather than boosting it', () => {
    expect(strengthOf(START, 10, addDays(START, -5))).toBe(1);
  });
});

describe('nextHalfLife', () => {
  it('seeds a first review from its rating', () => {
    expect(nextHalfLife(null, 1)).toBe(2);
    expect(nextHalfLife(null, 2)).toBe(5);
    expect(nextHalfLife(null, 3)).toBe(10);
  });

  it('stretches on later strong reviews', () => {
    expect(nextHalfLife(10, 3)).toBeCloseTo(22);
    expect(nextHalfLife(10, 2)).toBeCloseTo(15);
  });

  it('collapses on a weak review', () => {
    expect(nextHalfLife(40, 1)).toBe(20);
  });

  it('never exceeds the cap', () => {
    expect(nextHalfLife(170, 3)).toBe(MAX_HALF_LIFE);
    expect(nextHalfLife(MAX_HALF_LIFE, 3)).toBe(MAX_HALF_LIFE);
  });

  it('never collapses below the weak baseline', () => {
    let hl = 10;
    for (let i = 0; i < 20; i++) hl = nextHalfLife(hl, 1);
    expect(hl).toBe(MIN_HALF_LIFE);
  });
});

describe('dueDateFrom / isDue', () => {
  it('falls due once strength has decayed to roughly DUE_AT', () => {
    const due = dueDateFrom(START, 10);
    // 10 * log2(1/0.6) ≈ 7.37 days
    expect(due).toBe(addDays(START, 7));
    expect(strengthOf(START, 10, due)).toBeLessThan(DUE_AT + 0.05);
  });

  it('always gives at least one day of breathing room', () => {
    expect(dueDateFrom(START, MIN_HALF_LIFE)).toBe(addDays(START, 1));
    expect(dueDateFrom(START, 0.1)).toBe(addDays(START, 1));
  });

  it('is due on and after the due date, not before', () => {
    const due = addDays(START, 5);
    expect(isDue(due, addDays(START, 4))).toBe(false);
    expect(isDue(due, due)).toBe(true);
    expect(isDue(due, addDays(START, 6))).toBe(true);
  });
});

describe('strengthBand', () => {
  it('preserves the prototype thresholds', () => {
    expect(strengthBand(null)).toBeNull();
    expect(strengthBand(1)).toBe(0);
    expect(strengthBand(0.6)).toBe(0);
    expect(strengthBand(0.59)).toBe(1);
    expect(strengthBand(0.45)).toBe(1);
    expect(strengthBand(0.44)).toBe(2);
    expect(strengthBand(0.3)).toBe(2);
    expect(strengthBand(0.29)).toBe(3);
    expect(strengthBand(0.15)).toBe(3);
    expect(strengthBand(0.14)).toBe(4);
    expect(strengthBand(0)).toBe(4);
  });
});

describe('applyReview', () => {
  it('counts reps and only counts weak reviews as lapses', () => {
    let s = applyReview(null, { rating: 3, date: START });
    expect(s.reps).toBe(1);
    expect(s.lapses).toBe(0);

    s = applyReview(s, { rating: 1, date: addDays(START, 1) });
    expect(s.reps).toBe(2);
    expect(s.lapses).toBe(1);

    s = applyReview(s, { rating: 2, date: addDays(START, 2) });
    expect(s.reps).toBe(3);
    expect(s.lapses).toBe(1);
  });

  it('records the review date as the new last-reviewed day', () => {
    const s = applyReview(null, { rating: 2, date: '2026-03-04' });
    expect(s.lastDate).toBe('2026-03-04');
    expect(s.rating).toBe(2);
  });
});

/**
 * The behaviour the whole design rests on: a page that keeps going well should
 * stretch out to weeks, and one that keeps being fumbled should stay in the
 * user's face. Simulated over 90 days, always reviewing exactly on the due date.
 */
describe('90-day simulation', () => {
  /** Reviews the page every time it falls due, until the next due date passes `days`. */
  function simulate(rating: Rating, days = 90) {
    let s: PageSchedule | null = null;
    let day = START;
    let reviews = 0;
    while (true) {
      s = applyReview(s, { rating, date: day });
      reviews++;
      if (daysBetween(START, s.dueDate) > days) break;
      day = s.dueDate;
      if (reviews > 500) throw new Error('runaway simulation');
    }
    return { schedule: s, reviews };
  }

  it('stretches a consistently strong page toward the cap and needs few reviews', () => {
    const { schedule, reviews } = simulate(3);
    expect(schedule.halfLife).toBeGreaterThan(60);
    expect(schedule.lapses).toBe(0);
    // 10 -> 22 -> 48.4 -> 106.5, so 90 days needs only a handful of reviews.
    expect(reviews).toBeLessThanOrEqual(6);
  });

  it('keeps a consistently fumbled page at the floor and in heavy rotation', () => {
    const { schedule, reviews } = simulate(1);
    expect(schedule.halfLife).toBe(MIN_HALF_LIFE);
    expect(schedule.lapses).toBe(reviews);
    // Due every day at the floor, so ~90 reviews across 90 days.
    expect(reviews).toBeGreaterThan(60);
  });
});

/**
 * Transitions are driven by an explicit review sequence rather than the due-date
 * simulation above: once a page is stretched to a ~100-day half-life it simply
 * doesn't come due again inside 90 days, so a due-date-driven run can't express
 * "it went bad later".
 */
describe('changing fortunes', () => {
  function run(ratings: Rating[], from = START) {
    let s: PageSchedule | null = null;
    ratings.forEach((rating, i) => {
      s = applyReview(s, { rating, date: addDays(from, i) });
    });
    return s!;
  }

  it('collapses a page that goes bad after a good run', () => {
    const peak = run([3, 3, 3, 3]);
    expect(peak.halfLife).toBeGreaterThan(100);

    const collapsed = run([3, 3, 3, 3, 1, 1, 1]);
    expect(collapsed.halfLife).toBeLessThan(peak.halfLife / 4);
    expect(collapsed.lapses).toBe(3);
  });

  it('recovers a page that goes good after a bad run', () => {
    const floored = run(Array(10).fill(1) as Rating[]);
    expect(floored.halfLife).toBe(MIN_HALF_LIFE);

    const recovered = run([...(Array(10).fill(1) as Rating[]), 3, 3, 3, 3, 3]);
    expect(recovered.halfLife).toBeGreaterThan(20);
    // The lapse count is history and must not be erased by recovery.
    expect(recovered.lapses).toBe(10);
  });
});

/**
 * Replay is what keeps page_state honest when only *part* of a page's history is
 * removed — clearing one category, or a few pages. The property that matters is
 * that a replayed schedule is indistinguishable from one built review by review,
 * because the app treats the two as interchangeable.
 */
describe('replaySchedule', () => {
  const at = (rating: Rating, day: number) => ({ rating, date: addDays(START, day) });

  it('is null when no history survives', () => {
    expect(replaySchedule([])).toBeNull();
  });

  it('matches folding the same reviews one at a time', () => {
    const reviews = [at(3, 0), at(2, 5), at(1, 9), at(3, 12)];
    let folded: PageSchedule | null = null;
    for (const r of reviews) folded = applyReview(folded, r);
    expect(replaySchedule(reviews)).toEqual(folded);
  });

  it('reproduces a single review exactly', () => {
    expect(replaySchedule([at(2, 0)])).toEqual(applyReview(null, at(2, 0)));
  });

  it('forgets the review that was removed', () => {
    // A page logged strong three times, then the middle log deleted: the result
    // must equal the two remaining reviews, not the three-review schedule.
    const kept = [at(3, 0), at(3, 10)];
    expect(replaySchedule(kept)).toEqual(replaySchedule([at(3, 0), at(3, 10)]));
    expect(replaySchedule(kept)!.reps).toBe(2);
    expect(replaySchedule([at(3, 0), at(3, 5), at(3, 10)])!.reps).toBe(3);
  });

  it('keeps lapses from the surviving reviews only', () => {
    expect(replaySchedule([at(1, 0), at(1, 2), at(3, 4)])!.lapses).toBe(2);
    expect(replaySchedule([at(3, 4)])!.lapses).toBe(0);
  });

  it('ends on the last surviving review date', () => {
    expect(replaySchedule([at(3, 0), at(2, 7)])!.lastDate).toBe(addDays(START, 7));
  });
});
