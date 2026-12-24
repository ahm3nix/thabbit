import { addDays, daysBetween, type DayStr } from './dates';
import { isOnDay } from './weekdays';
import { LINES_PER_PAGE } from './target';

/**
 * How fast the range is actually being covered, and when it will therefore be
 * finished.
 *
 * This is what replaced goals. A goal asked the user to promise a date and then
 * measured them against it; this measures first and states the date that
 * follows, which is the same arithmetic run in the direction the user can
 * actually answer. Nothing here touches the database, so every number the
 * tracking screen prints is testable.
 *
 * **New pages, not pages read.** Everything below counts the day each page was
 * *first* covered inside the range. Re-reading page 5 is revision, and it is
 * counted everywhere else in the app — but it does not move you closer to the
 * end of the range, so counting it here would forecast a finish that never
 * arrives.
 */

/** How far back the measured pace looks. Recent enough to track a change of gear. */
export const PACE_WINDOW_DAYS = 30;

/** How sure the forecast is worth sounding. */
export type Confidence = 'none' | 'low' | 'fair';

export type Pace = {
  /** New pages covered inside the window. */
  pages: number;
  /**
   * Calendar days the window actually spans — capped by how long ago the first
   * page was covered, so someone three days in is not divided by thirty.
   */
  days: number;
  /** Days inside the window with at least one new page on them. */
  activeDays: number;
  /**
   * New pages per calendar day, rest days included. The rate the forecast uses,
   * because rest days are part of how long things really take.
   */
  perDay: number;
  /** New pages on the days that were read. Always the flattering number. */
  perActiveDay: number;
  confidence: Confidence;
};

export const NO_PACE: Pace = {
  pages: 0,
  days: 0,
  activeDays: 0,
  perDay: 0,
  perActiveDay: 0,
  confidence: 'none',
};

/**
 * The pace the last few weeks were actually kept at.
 *
 * `firstDates` is one day per page of the range, being the day that page was
 * first covered — exactly what `trackedPagesQuery` returns. Days outside the
 * window are dropped, but they still set where the window *starts*: a range
 * begun four days ago is measured over four days, not thirty, or every new
 * category would forecast the year 2032 on its first afternoon.
 */
export function observedPace({
  firstDates,
  today,
  windowDays = PACE_WINDOW_DAYS,
  lines = [],
}: {
  firstDates: readonly DayStr[];
  today: DayStr;
  windowDays?: number;
  /**
   * Lines standing on pages of the range not logged yet — each part-read page's
   * credit, in pages, dated by the last day it was worked.
   *
   * Without them someone reading a few lines a day had no pace at all, and no
   * finish date, until a page was whole. **Standing credit, not days of lines**:
   * a credit goes the moment its page is logged, and the page then counts once
   * on the day it was finished, so nothing is counted twice. `line_days` would
   * count the page's earlier lines and then the page again.
   */
  lines?: readonly { date: DayStr; amount: number }[];
}): Pace {
  const worked = lines.filter((l) => l.amount > 0);
  if (!firstDates.length && !worked.length) return NO_PACE;

  const windowStart = addDays(today, -(windowDays - 1));
  // The oldest page in the range, which is the closest thing there is to "when
  // this category started" — the app has never stored that as a date.
  const firstEver = [...firstDates, ...worked.map((l) => l.date)].reduce((min, d) => (d < min ? d : min));
  const start = firstEver > windowStart ? firstEver : windowStart;

  const inWindow = firstDates.filter((d) => d >= start && d <= today);
  const linesInWindow = worked.filter((l) => l.date >= start && l.date <= today);
  const days = Math.max(1, daysBetween(start, today) + 1);
  const activeDays = new Set([...inWindow, ...linesInWindow.map((l) => l.date)]).size;
  const pages = inWindow.length + linesInWindow.reduce((sum, l) => sum + l.amount, 0);

  return {
    pages,
    days,
    activeDays,
    perDay: pages / days,
    perActiveDay: activeDays > 0 ? pages / activeDays : 0,
    confidence: confidenceOf(pages, days, activeDays),
  };
}

/**
 * How firmly to state a forecast built on this much evidence.
 *
 * A rate from two days and one sitting is arithmetic, not a pattern, and a
 * finish date stated flatly from it will be wrong by months. The screen hedges
 * its wording on this rather than hiding the number, because a hedged date is
 * still the answer to the question.
 */
function confidenceOf(pages: number, days: number, activeDays: number): Confidence {
  if (pages === 0) return 'none';
  if (days < 7 || activeDays < 3) return 'low';
  return 'fair';
}

export type Forecast = {
  /** Pages of the range still to cover. */
  remaining: number;
  /** The rate this was worked out at, pages a day. */
  perDay: number;
  /** Days of reading still needed. */
  days: number;
  /** The day the range lands on at that rate. */
  finish: DayStr;
};

/**
 * When a range finishes, at a given pages-a-day.
 *
 * Used twice over: once with the measured pace, for "at the rate you are
 * going", and once with the user's own daily target, for "if you hold to two a
 * day". One function, because they are the same question.
 *
 * `readToday` is what keeps the date honest on both sides of a day's reading.
 * Today is a day you can still work in — until you have, in which case the
 * pages that are left need days that come *after* it. Without this the date
 * jumps back a day the moment the day's reading is done, which reads as a bug
 * however well the arithmetic is defended.
 *
 * Null when there is nothing left, or when no rate has been established: a
 * forecast from a pace of zero is an infinity, and the screen has better words
 * for that than a date in the year 20,000.
 */
export function forecastFinish({
  remaining,
  perDay,
  today,
  readToday,
}: {
  remaining: number;
  perDay: number;
  today: DayStr;
  readToday: boolean;
}): Forecast | null {
  if (!Number.isFinite(remaining) || !Number.isFinite(perDay)) return null;
  if (remaining <= 0 || perDay <= 0) return null;
  const days = Math.ceil(remaining / perDay);
  return {
    remaining,
    perDay,
    days,
    finish: addDays(today, readToday ? days : days - 1),
  };
}

/** New pages of the range covered on one particular day. */
export function pagesOn(firstDates: readonly DayStr[], day: DayStr): number {
  let n = 0;
  for (const d of firstDates) if (d === day) n += 1;
  return n;
}

/**
 * How well a chosen pages-a-day has actually been kept.
 *
 * A target used to be a number that could only answer "when would that finish".
 * This is the other half: pages owed since the day it was chosen, against pages
 * really covered since that day, so the app can say *you are seven pages behind*
 * rather than quietly recomputing a date that slides a day further off every
 * morning.
 */
export type TargetKeeping = {
  target: number;
  /** The day this target was chosen; the debt is measured from here. */
  from: DayStr;
  /** Calendar days from `from` to today, today included. 1 on the day it was set. */
  days: number;
  /** Pages owed by the end of yesterday, capped by the range. */
  expected: number;
  /** New pages covered from `from` onwards, today included. */
  done: number;
  /** Pages short of `expected`. 0 when level or ahead. */
  behind: number;
  /** Pages beyond everything owed including today's. 0 when level or behind. */
  ahead: number;
  todayDone: number;
  /**
   * Pages still to read today to have kept the target — **never more than the
   * range has left**.
   *
   * The cap is the whole of the difference between a target and a plan. Someone
   * on twenty a day with ten pages to go is not ten pages short of anything:
   * ten pages ends the range, and asking for twenty is asking for pages that do
   * not exist. The card said "10 to go" and "read 20 more pages today" in the
   * same breath, which is the app disagreeing with itself in the two lines the
   * reader compares first.
   */
  todayLeft: number;
  /**
   * Pages to read today to be **level** again — today's own, plus everything
   * owed before today.
   *
   * `todayLeft` answers "what does today ask of me"; this answers "what would
   * clear the debt". They are the same number until a day is missed. Capped by
   * what is left of the range, because a debt larger than the remaining pages
   * cannot be paid in pages that do not exist.
   *
   * Reading exactly this many lands level and not ahead: `done + catchUp`
   * equals what was due by the end of today.
   */
  catchUp: number;
};

/**
 * Behind, ahead, or level — measured from the day the target was chosen.
 *
 * **Today sits in a dead band, and that is the whole design.** Owing is counted
 * through yesterday; being ahead is counted past today's pages as well. So the
 * hours before you have read are not a debt (an app that opens saying "you are
 * behind" at six in the morning is one nobody keeps), reading today's number
 * lands you level, and reading past it puts you ahead. A page read today still
 * pays down an older debt the moment it is logged, because `done` counts today
 * — without that, someone who read ten pages to catch up would watch the figure
 * refuse to move all day.
 *
 * `remaining` is what is left of the range *now*, so `remaining + done` is what
 * was left when the target was set — the cap on everything that can be owed.
 * Nobody can be behind on pages that were never in front of them.
 *
 * Null when there is no target, or none has been recorded as starting anywhere,
 * which is the same as saying there is nothing yet to have kept.
 */
/**
 * A figure in pages, kept exact but with anything under half a line dropped —
 * that is arithmetic's dust, not a line anyone owes. The screen says the rest
 * in pages and lines.
 */
function toLine(pages: number): number {
  if (!(pages * LINES_PER_PAGE >= 0.5)) return 0;
  return Number(pages.toFixed(4));
}

export function targetKeeping({
  firstDates,
  today,
  target,
  from,
  remaining,
  earned = 0,
  earnedToday = 0,
  weekdays = null,
}: {
  firstDates: readonly DayStr[];
  today: DayStr;
  target: number;
  from: DayStr | null;
  remaining: number;
  /**
   * Lines read since `from` towards pages that are **not logged yet**, in pages.
   *
   * Only ever non-zero for a target of less than a page, where a day's reading
   * is a few lines and the page is not recorded until the day it is finished —
   * see `src/lib/credit.ts`. Without it a week of three-lines-a-day is a week
   * of days with nothing done: the debt would climb by a fifth of a page every
   * morning and be announced as "you are 1 page behind" on the fifth, to
   * someone who had not missed a day.
   */
  earned?: number;
  /** Of that, what today earned. What "today still asks for" is measured on. */
  earnedToday?: number;
  /**
   * The weekdays a category is read on (`categories.days`), or null for every
   * day.
   *
   * Such a category starts its range again on each of its days
   * (`startDueRounds`), so the only day it can owe anything is today, and only
   * when today is one of them. On its other days there is nothing to keep —
   * null, the same as no target — and last Friday's shortfall belongs to a
   * round that is over, so it is never carried into this one.
   */
  weekdays?: readonly number[] | null;
}): TargetKeeping | null {
  if (!Number.isFinite(target) || target <= 0 || !from) return null;
  if (weekdays) {
    if (!isOnDay(weekdays, today)) return null;
    if (from < today) from = today;
    // Lines from earlier days went into earlier rounds too.
    earned = earnedToday;
  }

  // A start date in the future is not a thing a user can produce, but the dev
  // clock can, and a negative span would print as a debt owed for time that has
  // not happened.
  const days = Math.max(1, daysBetween(from, today) + 1);
  const logged = firstDates.filter((d) => d >= from && d <= today).length;
  // Today's lines count as work done, but not as a page: the page they are part
  // of is still in front of the reader, so it is still in `remaining`.
  const done = logged + earned;
  const available = Math.max(0, remaining + logged);

  const dueByYesterday = Math.min(target * (days - 1), available);
  const dueByToday = Math.min(target * days, available);
  const todayDone = pagesOn(firstDates, today) + earnedToday;

  /*
   * **To the line, not the page.** These were rounded to whole pages, which was
   * right while everything counted was a page and wrong once lines were: a
   * two-lines-a-day target is never a whole page behind, so it could never be
   * behind at all, and twenty-three lines against a target of two was "1 page
   * ahead". Reported on device, 2026-09-30. A line is the finest thing the app
   * records, so it is the finest thing it says; the screen reads these back as
   * "1 page 6 lines" through `pagesAndLines`, which does the rounding.
   */
  const behind = toLine(dueByYesterday - done);
  // Capped by what is left of the range, for the reason on `todayLeft` above.
  const todayLeft = toLine(Math.min(target - todayDone, remaining));

  return {
    target,
    from,
    days,
    expected: dueByYesterday,
    done,
    behind,
    ahead: toLine(done - dueByToday),
    todayDone,
    todayLeft,
    catchUp: toLine(Math.min(behind + todayLeft, remaining)),
  };
}

/**
 * A stretch of time as a person feels it, in the unit that fits.
 *
 * "56 days" is a number; "about 8 weeks" is a stretch of life, and the second is
 * what decides whether a finish date lands. The screen turns this into words —
 * only the choosing is here, because the choosing is where it went wrong.
 *
 * **The units are the real ones.** The screen divided by 30 for a month and 365
 * for a year, and printed "about 4 months" directly above a date three and a
 * half months away. A card that exists to give one date and one span cannot
 * disagree with itself about which is which; 30.44 is the mean Gregorian month
 * and 365.25 the mean year, and with those the two agree.
 */
export const DAYS_IN_MONTH = 30.44;
export const DAYS_IN_YEAR = 365.25;

export type Span = {
  days: number;
  unit: 'days' | 'weeks' | 'months' | 'years';
  /** How many of `unit`, rounded. Equal to `days` when the unit is days. */
  count: number;
};

export function describeSpan(days: number): Span {
  // Under a fortnight, weeks are a coarser way of saying a number the reader can
  // already hold. Over two years, months stop being a span and become a count.
  if (days < 14) return { days, unit: 'days', count: days };
  if (days < 60) return { days, unit: 'weeks', count: Math.round(days / 7) };
  if (days < 730) return { days, unit: 'months', count: Math.round(days / DAYS_IN_MONTH) };
  return { days, unit: 'years', count: Math.round(days / DAYS_IN_YEAR) };
}

/**
 * A daily amount, at the precision it is actually known to.
 *
 * Ten and a third pages a day is not a claim anyone can act on, and printing it
 * as "10.3" borrows an air of measurement the figure does not have — it is a
 * division of two small counts. Above ten it is rounded whole; below, one
 * decimal, because the difference between half a page a day and one page a day
 * is most of a year on the whole mushaf.
 */
export function formatPerDay(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 10) return String(Math.round(n));
  return String(Math.round(n * 10) / 10);
}

/**
 * The same rate, in the unit a person would say it in.
 *
 * **"0.6 a day" is the single most confusing thing this screen ever printed.**
 * Nobody reads six tenths of a page as a quantity; they read it as a sum they
 * are being asked to check, and then they check it against the one a day they
 * know they read and conclude the app is wrong. It is not wrong — the missing
 * three days of the week are in the divisor — but a number that has to be
 * explained is the wrong number to have chosen.
 *
 * Below a page a day the rate is stated **per week**, where the same fact comes
 * out as a whole number of pages: four a week, which is exactly what someone
 * reading a page on four days would say themselves. Below a page a week, per
 * month, for the same reason. At a page a day or more the daily figure is
 * already a plain quantity and stays.
 */
export type Rate = { unit: 'day' | 'week' | 'month'; count: number };

export function describeRate(perDay: number): Rate | null {
  if (!Number.isFinite(perDay) || perDay <= 0) return null;
  if (perDay >= 1) return { unit: 'day', count: Math.round(perDay * 10) / 10 };
  // Rounded, then floored at one: "about 0 pages a week" is not a rate, and
  // anyone at that pace is better told the honest minimum than a zero.
  const weekly = Math.round(perDay * 7);
  if (weekly >= 1) return { unit: 'week', count: weekly };
  return { unit: 'month', count: Math.max(1, Math.round(perDay * DAYS_IN_MONTH)) };
}

/**
 * The daily amount that would land the range on a given day — the inverse, for
 * anyone who holds the question the other way round.
 *
 * Null for a day that has already passed, which is not a pace but a regret.
 */
export function paceForFinish({
  remaining,
  finish,
  today,
}: {
  remaining: number;
  finish: DayStr;
  today: DayStr;
}): number | null {
  if (!Number.isFinite(remaining) || remaining <= 0) return null;
  const days = daysBetween(today, finish) + 1;
  if (days <= 0) return null;
  return remaining / days;
}
