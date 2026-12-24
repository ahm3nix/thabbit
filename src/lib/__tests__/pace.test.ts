import { addDays, type DayStr } from '../dates';
import {
  describeRate,
  describeSpan,
  forecastFinish,
  formatPerDay,
  observedPace,
  paceForFinish,
  pagesOn,
  targetKeeping,
  DAYS_IN_MONTH,
  DAYS_IN_YEAR,
  PACE_WINDOW_DAYS,
} from '../pace';

const TODAY: DayStr = '2026-08-10';

/** `n` pages all first covered on the same day — a single sitting. */
const onDay = (day: DayStr, n: number): DayStr[] => Array.from({ length: n }, () => day);

/** One page a day, on each of the `n` days ending today. */
const daily = (n: number, perDay = 1, today = TODAY): DayStr[] =>
  Array.from({ length: n }, (_, i) => onDay(addDays(today, -(n - 1 - i)), perDay)).flat();

describe('observedPace', () => {
  it('has nothing to say before a single page is read', () => {
    expect(observedPace({ firstDates: [], today: TODAY })).toMatchObject({
      perDay: 0,
      confidence: 'none',
    });
  });

  it('divides pages by calendar days, rest days included', () => {
    // Ten days, twenty pages, but only read on ten of the days.
    const pace = observedPace({ firstDates: daily(10, 2), today: TODAY });
    expect(pace.pages).toBe(20);
    expect(pace.days).toBe(10);
    expect(pace.perDay).toBe(2);
  });

  it('measures from the first page, not from a full window', () => {
    // Four days in. Dividing by thirty would forecast a finish years out on the
    // strength of a good first week, which is the failure this guards.
    const pace = observedPace({ firstDates: daily(4, 3), today: TODAY });
    expect(pace.days).toBe(4);
    expect(pace.perDay).toBe(3);
  });

  it('counts a rest day against the pace', () => {
    // Six pages on the first day of a six-day stretch, nothing since.
    const pace = observedPace({ firstDates: onDay(addDays(TODAY, -5), 6), today: TODAY });
    expect(pace.days).toBe(6);
    expect(pace.perDay).toBe(1);
    expect(pace.activeDays).toBe(1);
    expect(pace.perActiveDay).toBe(6);
  });

  it('forgets reading older than the window', () => {
    const old = onDay(addDays(TODAY, -(PACE_WINDOW_DAYS + 10)), 50);
    const recent = daily(5, 1);
    const pace = observedPace({ firstDates: [...old, ...recent], today: TODAY });
    expect(pace.pages).toBe(5);
    expect(pace.days).toBe(PACE_WINDOW_DAYS);
  });

  it('reports no pace at all when the window is empty but history is not', () => {
    const old = onDay(addDays(TODAY, -60), 30);
    expect(observedPace({ firstDates: old, today: TODAY })).toMatchObject({
      pages: 0,
      perDay: 0,
      confidence: 'none',
    });
  });

  it('hedges a rate built on a couple of days', () => {
    expect(observedPace({ firstDates: daily(2, 5), today: TODAY }).confidence).toBe('low');
  });

  it('hedges a fortnight of reading done in two sittings', () => {
    const twice = [...onDay(addDays(TODAY, -13), 10), ...onDay(TODAY, 10)];
    expect(observedPace({ firstDates: twice, today: TODAY }).confidence).toBe('low');
  });

  it('is fair about a steady week', () => {
    expect(observedPace({ firstDates: daily(7, 2), today: TODAY }).confidence).toBe('fair');
  });

  it('ignores a date in the future rather than stretching the window round it', () => {
    const pace = observedPace({ firstDates: [...daily(5, 1), addDays(TODAY, 3)], today: TODAY });
    expect(pace.pages).toBe(5);
  });
});

describe('forecastFinish', () => {
  it('lands today when today is still free and one day is enough', () => {
    const f = forecastFinish({ remaining: 2, perDay: 2, today: TODAY, readToday: false })!;
    expect(f.days).toBe(1);
    expect(f.finish).toBe(TODAY);
  });

  it('lands tomorrow for the same work once today has been read', () => {
    // The one that reads as a bug if it is got wrong: finishing today's pages
    // must not pull the finish date backwards.
    const f = forecastFinish({ remaining: 2, perDay: 2, today: TODAY, readToday: true })!;
    expect(f.finish).toBe(addDays(TODAY, 1));
  });

  it('rounds part days up, because a part day is still a day', () => {
    const f = forecastFinish({ remaining: 10, perDay: 3, today: TODAY, readToday: false })!;
    expect(f.days).toBe(4);
    expect(f.finish).toBe(addDays(TODAY, 3));
  });

  it('handles a pace below a page a day', () => {
    const f = forecastFinish({ remaining: 10, perDay: 0.5, today: TODAY, readToday: false })!;
    expect(f.days).toBe(20);
  });

  it('says nothing when there is nothing left', () => {
    expect(forecastFinish({ remaining: 0, perDay: 3, today: TODAY, readToday: true })).toBeNull();
  });

  it('says nothing rather than a date in the year 20,000', () => {
    expect(forecastFinish({ remaining: 10, perDay: 0, today: TODAY, readToday: false })).toBeNull();
  });

  it('refuses nonsense', () => {
    expect(
      forecastFinish({ remaining: NaN, perDay: 2, today: TODAY, readToday: false }),
    ).toBeNull();
    expect(
      forecastFinish({ remaining: 10, perDay: Infinity, today: TODAY, readToday: false }),
    ).toBeNull();
  });
});

describe('the measured pace and the forecast agree', () => {
  it('finishes a range in the time the rate implies', () => {
    // Two a day for a fortnight, 28 pages done of a 60-page range.
    const pace = observedPace({ firstDates: daily(14, 2), today: TODAY });
    const f = forecastFinish({
      remaining: 60 - 28,
      perDay: pace.perDay,
      today: TODAY,
      readToday: true,
    })!;
    expect(pace.perDay).toBe(2);
    expect(f.days).toBe(16);
    expect(f.finish).toBe(addDays(TODAY, 16));
  });
});

describe('targetKeeping', () => {
  /** The common shape: a target set `daysAgo`, and what has been read since. */
  const keep = ({
    target = 1,
    daysAgo = 0,
    firstDates = [] as DayStr[],
    remaining = 100,
    earned = 0,
    earnedToday = 0,
  }) =>
    targetKeeping({
      firstDates,
      today: TODAY,
      target,
      from: addDays(TODAY, -daysAgo),
      remaining,
      earned,
      earnedToday,
    });

  describe('a target of less than a page, kept in lines', () => {
    // Three lines a day. The page they are part of is not logged until the day
    // it is finished, so without `earnedToday` every one of those days reads as
    // a day with nothing done — see `src/lib/credit.ts`.
    it('counts today’s lines as today’s work', () => {
      const k = keep({ target: 0.2, daysAgo: 0, earned: 0.2, earnedToday: 0.2 })!;
      expect(k.todayDone).toBeCloseTo(0.2);
      expect(k.todayLeft).toBe(0);
    });

    it('still asks for the day before its lines are read', () => {
      const k = keep({ target: 0.2, daysAgo: 0 })!;
      expect(k.todayLeft).toBeCloseTo(0.2);
    });

    it('does not run up a debt on a week of days that were all read', () => {
      // Four days of lines and no page finished: the fifth day's share is due,
      // and nothing more.
      // Five days at a fifth of a page: the page is still unlogged, and all of
      // it has been earned.
      const k = keep({ target: 0.2, daysAgo: 4, earned: 1, earnedToday: 0.2 })!;
      expect(k.behind).toBe(0);
    });

    it('leaves the pages of the range alone', () => {
      // Lines are work, not a page: `available` is still what the range holds,
      // so a part-read page cannot make the range finish early.
      const k = keep({ target: 0.2, daysAgo: 0, remaining: 10, earned: 0.2, earnedToday: 0.2 })!;
      expect(k.todayLeft).toBe(0);
      expect(k.catchUp).toBe(0);
    });
  });

  it('says nothing when no target has been chosen', () => {
    expect(targetKeeping({ firstDates: [], today: TODAY, target: 0, from: TODAY, remaining: 10 }))
      .toBeNull();
  });

  it('says nothing when a target has no day it started on', () => {
    // A target restored from a backup made before the column existed.
    expect(targetKeeping({ firstDates: [], today: TODAY, target: 3, from: null, remaining: 10 }))
      .toBeNull();
  });

  it('owes nothing on the day the target is set', () => {
    // The dead band at its widest: chosen this morning, nothing read, and the
    // app must not already be telling the user they have failed.
    const k = keep({ target: 3 })!;
    expect(k.days).toBe(1);
    expect(k.behind).toBe(0);
    expect(k.ahead).toBe(0);
    expect(k.todayLeft).toBe(3);
  });

  it('counts a missed day as pages behind', () => {
    // Set 1 a day a week ago, read one page on the first day and nothing since.
    const k = keep({ target: 1, daysAgo: 7, firstDates: onDay(addDays(TODAY, -7), 1) })!;
    expect(k.days).toBe(8);
    expect(k.expected).toBe(7);
    expect(k.done).toBe(1);
    expect(k.behind).toBe(6);
    expect(k.ahead).toBe(0);
  });

  it('is level when every day has been kept, today included', () => {
    const k = keep({ target: 2, daysAgo: 4, firstDates: daily(5, 2) })!;
    expect(k.done).toBe(10);
    expect(k.behind).toBe(0);
    expect(k.ahead).toBe(0);
    expect(k.todayLeft).toBe(0);
  });

  it('does not call today a debt before the day is out', () => {
    // Four days kept, and today has not been read yet. Yesterday's pages are all
    // paid, so nothing is owed — today is still the user's to spend.
    const k = keep({ target: 2, daysAgo: 4, firstDates: daily(4, 2, addDays(TODAY, -1)) })!;
    expect(k.todayDone).toBe(0);
    expect(k.behind).toBe(0);
    expect(k.todayLeft).toBe(2);
  });

  it('pays down an old debt with pages read today', () => {
    // Six days at 1 a day with nothing read, then ten pages this afternoon. The
    // figure has to move the moment they are logged, or catching up looks futile.
    const k = keep({ target: 1, daysAgo: 6, firstDates: onDay(TODAY, 10) })!;
    expect(k.expected).toBe(6);
    expect(k.done).toBe(10);
    expect(k.behind).toBe(0);
    expect(k.ahead).toBe(3); // ten read, seven owed including today's
  });

  it('counts pages past everything owed as being ahead', () => {
    const k = keep({ target: 1, daysAgo: 2, firstDates: daily(3, 4) })!;
    expect(k.done).toBe(12);
    expect(k.ahead).toBe(9);
    expect(k.behind).toBe(0);
  });

  it('ignores reading done before the target was chosen', () => {
    // Twenty pages last month do not excuse this week. The target starts a fresh
    // count, which is also what makes changing the number forgive an old debt.
    const k = keep({
      target: 1,
      daysAgo: 3,
      firstDates: [...onDay(addDays(TODAY, -20), 20), ...onDay(addDays(TODAY, -3), 1)],
    })!;
    expect(k.done).toBe(1);
    expect(k.expected).toBe(3);
    expect(k.behind).toBe(2);
  });

  it('never owes more pages than the range has left', () => {
    // Two a day for a year against a range of five pages. Uncapped, this would
    // say seven hundred pages behind on a range nobody could be behind on.
    const k = keep({ target: 2, daysAgo: 365, remaining: 5 })!;
    expect(k.expected).toBe(5);
    expect(k.behind).toBe(5);
  });

  it('owes nothing at all once the range is finished', () => {
    const k = keep({ target: 2, daysAgo: 30, firstDates: onDay(addDays(TODAY, -30), 8), remaining: 0 })!;
    expect(k.expected).toBe(8);
    expect(k.behind).toBe(0);
  });

  it('treats a start date in the future as today', () => {
    // Only the dev clock can produce this, and a negative span would print as a
    // debt owed for days that have not happened.
    const k = targetKeeping({
      firstDates: [],
      today: TODAY,
      target: 2,
      from: addDays(TODAY, 5),
      remaining: 10,
    })!;
    expect(k.days).toBe(1);
    expect(k.behind).toBe(0);
  });
});

describe('catching up', () => {
  const keep = (o: { target: number; daysAgo: number; firstDates: DayStr[]; remaining: number }) =>
    targetKeeping({
      firstDates: o.firstDates,
      today: TODAY,
      target: o.target,
      from: addDays(TODAY, -o.daysAgo),
      remaining: o.remaining,
    })!;

  /*
   * The number the plan card prints under "you are N pages behind". Reading it
   * has to land the reader **level** — not still short, and not ahead, either
   * of which would make the sentence above it a lie.
   */
  /** Six pages, two on each of three days early in the stretch. Nothing since. */
  const earlyOnly: DayStr[] = [
    ...onDay(addDays(TODAY, -9), 2),
    ...onDay(addDays(TODAY, -8), 2),
    ...onDay(addDays(TODAY, -7), 2),
  ];

  it('clears the debt and today, exactly', () => {
    // 2 a day for 10 days, only 6 pages read, nothing today.
    const k = keep({ target: 2, daysAgo: 9, firstDates: earlyOnly, remaining: 40 });
    expect(k.behind).toBe(12);
    expect(k.todayLeft).toBe(2);
    expect(k.catchUp).toBe(14);

    // Read exactly that many today and nothing is owed either way.
    const after = keep({
      target: 2,
      daysAgo: 9,
      firstDates: [...earlyOnly, ...Array<DayStr>(14).fill(TODAY)],
      remaining: 40 - 14,
    });
    expect(after.behind).toBe(0);
    expect(after.ahead).toBe(0);
  });

  it('is just today’s pages while nothing is owed', () => {
    const k = keep({ target: 2, daysAgo: 0, firstDates: [], remaining: 40 });
    expect(k.behind).toBe(0);
    expect(k.catchUp).toBe(k.todayLeft);
  });

  // A debt cannot be paid in pages the range does not have.
  it('never asks for more pages than are left', () => {
    const k = keep({ target: 5, daysAgo: 20, firstDates: [], remaining: 3 });
    expect(k.catchUp).toBe(3);
  });

  it('counts what has already been read today against it', () => {
    const k = keep({ target: 2, daysAgo: 9, firstDates: [...earlyOnly, TODAY], remaining: 39 });
    expect(k.todayLeft).toBe(1);
    expect(k.catchUp).toBe(k.behind + 1);
  });

  /*
   * The end of the range, where a target stops being the answer.
   *
   * Reported from the phone: a twenty-a-day target on a range with ten pages
   * left printed "10 to go" and "read 20 more pages today" one line apart. Ten
   * pages ends the range; the twenty was asking for pages that do not exist.
   */
  it('asks for no more than the range has left, on the day as well as the debt', () => {
    const k = keep({ target: 20, daysAgo: 0, firstDates: [], remaining: 10 });
    expect(k.todayLeft).toBe(10);
    expect(k.catchUp).toBe(10);
  });

  it('takes today’s reading off the capped ask', () => {
    // 20 a day, 4 pages of the range read today, 6 left after them.
    const k = keep({ target: 20, daysAgo: 0, firstDates: onDay(TODAY, 4), remaining: 6 });
    expect(k.todayDone).toBe(4);
    expect(k.todayLeft).toBe(6);
  });

  /** A finished range asks for nothing, however large the target. */
  it('asks for nothing once the range is done', () => {
    const k = keep({ target: 20, daysAgo: 3, firstDates: onDay(TODAY, 20), remaining: 0 });
    expect(k.todayLeft).toBe(0);
    expect(k.catchUp).toBe(0);
  });

  /**
   * Half a page a day, which the target stepper now offers.
   *
   * A fraction has to survive the whole of this arithmetic: a page every other
   * day is a real plan, and rounding it to one or to nothing would either
   * double the ask or delete it.
   */
  it('keeps a fractional target', () => {
    // Set 10 days ago, nothing read: half a page a day owes 4.5 by yesterday.
    const k = keep({ target: 0.5, daysAgo: 9, firstDates: [], remaining: 40 });
    // Exact: the screen says it as "4 pages 8 lines".
    expect(k.behind).toBe(4.5);
    expect(k.todayLeft).toBe(0.5);
  });
});

describe('keeping a target of lines', () => {
  const keep = (o: { target: number; daysAgo: number; earned: number; earnedToday: number }) =>
    targetKeeping({
      firstDates: [],
      today: TODAY,
      target: o.target,
      from: addDays(TODAY, -o.daysAgo),
      remaining: 300,
      earned: o.earned,
      earnedToday: o.earnedToday,
    })!;
  const lines = (pages: number) => Math.round(pages * 15);

  // Reported on device: two lines a day, twenty-three read, and the card said
  // "1 page ahead". It is twenty-one lines ahead.
  it('says how far ahead to the line', () => {
    const k = keep({ target: 2 / 15, daysAgo: 0, earned: 23 / 15, earnedToday: 23 / 15 });
    expect(lines(k.ahead)).toBe(21);
    expect(k.behind).toBe(0);
  });

  // Two lines a day for three days, none read: four lines owed by yesterday.
  // Rounded to pages that was nothing, so a lines target could never be behind.
  it('can be behind by less than a page', () => {
    const k = keep({ target: 2 / 15, daysAgo: 2, earned: 0, earnedToday: 0 });
    expect(lines(k.behind)).toBe(4);
    expect(lines(k.catchUp)).toBe(6);
  });
});

describe('pagesOn', () => {
  it('counts only the pages first covered on that day', () => {
    expect(pagesOn([...onDay(TODAY, 3), ...onDay(addDays(TODAY, -1), 5)], TODAY)).toBe(3);
  });

  it('is zero for a day nothing was read on', () => {
    expect(pagesOn(onDay(addDays(TODAY, -1), 5), TODAY)).toBe(0);
  });
});

describe('paceForFinish', () => {
  it('spreads what is left over the days available, today included', () => {
    expect(paceForFinish({ remaining: 10, finish: addDays(TODAY, 4), today: TODAY })).toBe(2);
  });

  it('asks for all of it today when today is the day', () => {
    expect(paceForFinish({ remaining: 10, finish: TODAY, today: TODAY })).toBe(10);
  });

  it('has no answer for a day already gone', () => {
    expect(paceForFinish({ remaining: 10, finish: addDays(TODAY, -1), today: TODAY })).toBeNull();
  });

  it('has no answer when there is nothing left to do', () => {
    expect(paceForFinish({ remaining: 0, finish: addDays(TODAY, 4), today: TODAY })).toBeNull();
  });
});

describe('describeSpan', () => {
  it('leaves a short span as plain days', () => {
    expect(describeSpan(1)).toEqual({ days: 1, unit: 'days', count: 1 });
    expect(describeSpan(13)).toEqual({ days: 13, unit: 'days', count: 13 });
  });

  it('turns a fortnight or more into weeks', () => {
    expect(describeSpan(14)).toEqual({ days: 14, unit: 'weeks', count: 2 });
    expect(describeSpan(59)).toEqual({ days: 59, unit: 'weeks', count: 8 });
  });

  it('turns two months or more into months', () => {
    expect(describeSpan(60).unit).toBe('months');
    expect(describeSpan(729).unit).toBe('months');
    expect(describeSpan(730).unit).toBe('years');
  });

  /*
   * The bug this exists to hold down. Dividing by 30 called 105 days "about 4
   * months" — and the card printed that directly under a date three and a half
   * months away, so its two numbers disagreed with each other. A month is not
   * 30 days.
   */
  it('counts months and years at their real length', () => {
    expect(describeSpan(105).count).toBe(3);
    expect(describeSpan(184).count).toBe(6);
    expect(describeSpan(365).count).toBe(12);
    expect(describeSpan(1096)).toEqual({ days: 1096, unit: 'years', count: 3 });
  });

  it('never claims a span longer than the days it was given', () => {
    for (let days = 14; days < 4000; days += 7) {
      const span = describeSpan(days);
      const perUnit = { days: 1, weeks: 7, months: DAYS_IN_MONTH, years: DAYS_IN_YEAR }[span.unit];
      // Within half a unit either way is what "about" is allowed to mean.
      expect(Math.abs(span.count * perUnit - days)).toBeLessThanOrEqual(perUnit / 2);
    }
  });
});

describe('formatPerDay', () => {
  it('keeps one decimal below ten, where the decimal is the whole story', () => {
    expect(formatPerDay(0.571)).toBe('0.6');
    expect(formatPerDay(0.5)).toBe('0.5');
    expect(formatPerDay(1)).toBe('1');
    expect(formatPerDay(9.94)).toBe('9.9');
  });

  it('rounds whole above ten, where the decimal is false precision', () => {
    expect(formatPerDay(10.3)).toBe('10');
    expect(formatPerDay(15.5)).toBe('16');
  });

  it('says zero for anything that is not a rate', () => {
    expect(formatPerDay(0)).toBe('0');
    expect(formatPerDay(-1)).toBe('0');
    expect(formatPerDay(Number.NaN)).toBe('0');
    expect(formatPerDay(Number.POSITIVE_INFINITY)).toBe('0');
  });
});

describe('describeRate', () => {
  /*
   * The reason this function exists. 4 pages over 7 days is 0.571 a day, and
   * "0.6 a day" was read as a mistake by the one person using the app — nobody
   * holds six tenths of a page as a quantity. The same fact per week is 4, which
   * is exactly what they would have said themselves.
   */
  it('states a sub-daily rate per week, as a whole number', () => {
    expect(describeRate(4 / 7)).toEqual({ unit: 'week', count: 4 });
    expect(describeRate(0.5)).toEqual({ unit: 'week', count: 4 });
    expect(describeRate(1 / 7)).toEqual({ unit: 'week', count: 1 });
  });

  it('keeps a daily rate daily once a page a day is reached', () => {
    expect(describeRate(1)).toEqual({ unit: 'day', count: 1 });
    expect(describeRate(1.53)).toEqual({ unit: 'day', count: 1.5 });
    expect(describeRate(12.4)).toEqual({ unit: 'day', count: 12.4 });
  });

  // "About 0 pages a week" is not a rate. Anyone this slow is owed the honest
  // minimum in a unit that can carry it.
  it('drops to months rather than rounding a rate away to nothing', () => {
    expect(describeRate(0.05)).toEqual({ unit: 'month', count: 2 });
    expect(describeRate(0.001)).toEqual({ unit: 'month', count: 1 });
  });

  it('has no answer for something that is not a rate', () => {
    expect(describeRate(0)).toBeNull();
    expect(describeRate(-1)).toBeNull();
    expect(describeRate(Number.NaN)).toBeNull();
  });
});

describe('observedPace with lines', () => {
  // Someone on a few lines a day had no pace, and so no date, until a page was
  // whole. The lines standing on pages not yet logged are progress.
  it('measures a pace from lines alone', () => {
    const p = observedPace({
      firstDates: [],
      today: TODAY,
      lines: [{ date: addDays(TODAY, -1), amount: 0.5 }, { date: TODAY, amount: 0.5 }],
    });
    expect(p.pages).toBe(1);
    expect(p.days).toBe(2);
    expect(p.perDay).toBe(0.5);
    expect(p.activeDays).toBe(2);
  });

  it('adds lines to whole pages without counting a day twice', () => {
    const p = observedPace({ firstDates: [TODAY, TODAY], today: TODAY, lines: [{ date: TODAY, amount: 0.2 }] });
    expect(p.pages).toBeCloseTo(2.2);
    expect(p.activeDays).toBe(1);
  });
});

describe('targetKeeping for a category read on chosen weekdays', () => {
  // 2026-10-23 is a Friday, the 24th a Saturday.
  const FRI = '2026-10-23';
  const SAT = '2026-10-24';
  const FRIDAYS = [5];

  it('owes nothing on a day that is not one of its days', () => {
    expect(
      targetKeeping({ firstDates: [], today: SAT, target: 5, from: '2026-10-01', remaining: 10, weekdays: FRIDAYS }),
    ).toBeNull();
  });

  it('owes only today on one of its days, however long ago the target was set', () => {
    const k = targetKeeping({ firstDates: [], today: FRI, target: 5, from: '2026-10-01', remaining: 10, weekdays: FRIDAYS });
    expect(k?.behind).toBe(0);
    expect(k?.todayLeft).toBe(5);
  });

  it('counts what today read towards today', () => {
    const k = targetKeeping({
      firstDates: [FRI, FRI],
      today: FRI,
      target: 5,
      from: '2026-10-01',
      remaining: 8,
      earned: 3,
      earnedToday: 0,
      weekdays: FRIDAYS,
    });
    expect(k?.todayDone).toBe(2);
    expect(k?.todayLeft).toBe(3);
    // Lines from last week's round are not paid into this one.
    expect(k?.done).toBe(2);
  });
});
