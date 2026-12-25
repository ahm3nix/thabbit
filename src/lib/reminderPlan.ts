import { addDays, parseDay, type DayStr } from './dates';
import { PRAYER_ALERT_PREFIX } from './prayer';
import { formatReminderTime, parseReminderTimes, type ReminderTime } from './reminderTime';

/**
 * Which reminders should be sitting in the queue, and for when.
 *
 * Pure arithmetic, kept apart from `reminders.ts` for the same reason
 * `reminderTime.ts` is: importing expo-notifications registers push listeners as
 * a side effect of the import, so anything that wants a unit test has to live on
 * this side of the line.
 *
 * ## Why there is a plan at all
 *
 * A reminder used to be one repeating daily alarm per category. Android fires
 * those forever without the app being involved, which is exactly their virtue
 * and exactly their limitation: **the words are fixed when the alarm is set, and
 * a single occurrence of a repeat cannot be called off.** So the reminder rang
 * at eight whether or not you had already read at six, and the only honest thing
 * it could say was "read" rather than anything about what was outstanding.
 *
 * A reminder that asks for work already done is the one that teaches you to
 * swipe reminders away. So the repeat is gone. In its place each subject gets a
 * short queue of one-shot alarms, one per day, and **today's is simply left out
 * of the queue when today's reading is done**. Nothing has to be cancelled at
 * the moment of reading; the queue is rebuilt and today's slot is no longer in
 * it.
 *
 * ## What that costs, and how it is paid
 *
 * One-shot alarms run out. A repeat survived a phone that never opened the app
 * again; a queue only reaches as far as it was filled. So the queue is refilled
 * on every launch and every return from the background — see
 * `syncRemindersFromDb`'s callers — and it is filled deep enough that the
 * refills are a formality rather than a dependency: two weeks, which is longer
 * than anyone goes without opening an app they still want reminders from.
 *
 * The depth is shared out rather than fixed, because the queue is a per-app
 * resource and eight categories asking for fourteen days each is a hundred and
 * twelve pending alarms for a to-do list. `MAX_SCHEDULED` caps the total and the
 * horizon shrinks to fit — never below `MIN_HORIZON_DAYS`, since a queue one day
 * deep is a repeat with extra steps.
 */

/** How far ahead the queue is filled when there is room for it. */
export const HORIZON_DAYS = 14;
/** The floor that cap-sharing may not push the horizon below. */
export const MIN_HORIZON_DAYS = 3;
/** Total pending alarms this app is willing to hold across every subject. */
export const MAX_SCHEDULED = 48;

/**
 * Who a reminder is for.
 *
 * The app-wide reminder and a category's own are the same machinery pointed at
 * different questions — "revise today" against "read your two pages of Sabaq" —
 * and they were drifting apart when each had its own scheduler. Now one plan
 * covers both, which is also why the app-wide one finally observes the same
 * "already done" rule the categories do.
 */
export type ReminderSubject =
  | { kind: 'app' }
  | {
      kind: 'category';
      id: number;
      name: string;
      /** Pages a day, so the reminder can name the amount. 0 means none set. */
      dailyGoal: number;
    }
  | {
      /**
       * A daily ruqyah routine from the Du'a tab. It is kept or not kept — no
       * amount — so `pagesToday` is 1 once the routine is finished today and 0
       * until then, which settles today's slot by the same rule as the
       * app-wide reminder.
       */
      kind: 'dua';
      routine: 'morning' | 'evening' | 'sleep';
      /** Items done today, out of `total`: named on today's slot only. */
      done: number;
      total: number;
    }
  | {
      /**
       * Surah al-Kahf on Fridays. Kept or not kept, like a routine:
       * `pagesToday` is 1 once every page of the surah is read today. Rings
       * only on the days in `weekdays`.
       */
      kind: 'kahf';
      /** Its first page, which tapping the reminder opens. */
      page: number;
    };

export type ReminderSource = {
  subject: ReminderSubject;
  /**
   * `HH:MM`, or several of them comma-separated (a category, since
   * 2026-10-24), or null for a subject that wants no reminder. Each time is a
   * reminder of its own; once today is settled, every one of today's stands
   * down together.
   */
  remindAt: string | null;
  /**
   * The times on a given day, for a reminder that follows the prayers rather than
   * the clock — the evening adhkar "at Asr" (his ask, 2026-12-06). When present it
   * is used instead of `remindAt`.
   */
  timesOn?: (day: DayStr) => ReminderTime[];
  /** Distinct pages logged against this subject today. */
  pagesToday: number;
  /**
   * Pages of the range this category has left to cover this round.
   *
   * Not a display figure — it is what caps the day's ask. See `todayTarget`.
   * Undefined for the app-wide reminder, which is not about any one range.
   */
  remaining?: number;
  /**
   * Pages of this subject's range that are past their due date **right now**.
   *
   * A second, different reason to open the app: `remaining` is ground you have
   * not covered, this is ground you covered and that has gone quiet since. A
   * hafiz whose range is finished has `remaining: 0` and may still have forty
   * pages here.
   *
   * Undefined when the strength extra is off, which is the honest value — the
   * app is not tracking the answer, rather than tracking it and finding zero.
   */
  due?: number;
  /**
   * Days of the week this subject rings on, 0 = Sunday … 5 = Friday. Undefined
   * is every day.
   *
   * A weekly subject takes no share of `MAX_SCHEDULED` from the daily ones: it
   * holds at most two alarms in a fortnight, and counting it as a whole subject
   * would cut every other reminder's horizon to make room for alarms it never
   * schedules.
   */
  weekdays?: readonly number[];
};

export type PlannedReminder = {
  /** Unique per subject *and* day — this is what the queue is reconciled on. */
  identifier: string;
  subject: ReminderSubject;
  day: DayStr;
  /** The local instant it should fire. */
  at: Date;
  /**
   * Pages this reminder should ask for, or 0 for one that names no amount.
   *
   * On today's own slot this is what is *left* of today — someone who has read
   * five of their ten does not want to be told at eight in the evening to read
   * ten. On later days nothing has been read yet, so it is the whole target.
   */
  pages: number;
  /**
   * How many pages have gone quiet, and **only ever on today's slot**.
   *
   * A notification's words are fixed when it is queued, and the queue runs a
   * fortnight ahead. A count worked out now is true of today and drifts every
   * day after it — a page falls due, a page gets revised — so next Tuesday's
   * alarm would be carrying this Tuesday's number. Today's is the one day the
   * figure is worth stating, and the queue is rebuilt on every launch and every
   * return from the background, so it is restated as often as it can be.
   *
   * 0 on every later day, and on today when there is nothing due or the extra
   * is off.
   */
  due: number;
};

export const APP_REMINDER_PREFIX = 'hifz-daily-reminder';
export const CATEGORY_REMINDER_PREFIX = 'hifz-category-reminder-';
export const DUA_REMINDER_PREFIX = 'hifz-dua-reminder-';
export const KAHF_REMINDER_PREFIX = 'hifz-kahf-reminder';
/** Friday, as `Date.getDay()` counts. */
export const FRIDAY = 5;


export function reminderPrefix(subject: ReminderSubject): string {
  if (subject.kind === 'app') return APP_REMINDER_PREFIX;
  if (subject.kind === 'dua') return `${DUA_REMINDER_PREFIX}${subject.routine}`;
  if (subject.kind === 'kahf') return KAHF_REMINDER_PREFIX;
  return `${CATEGORY_REMINDER_PREFIX}${subject.id}`;
}

/**
 * Where tapping a reminder takes you — carried on the notification as
 * `data.url` and followed by `src/lib/notificationTaps.ts`.
 *
 * Until 2026-10-10 a tap only opened the app, at whatever screen it was last
 * on, so a reminder to read Sabaq left you to find Sabaq. Now each one opens
 * what it is about.
 */
export function urlForSubject(subject: ReminderSubject): string {
  if (subject.kind === 'category') return `/read?category=${subject.id}`;
  if (subject.kind === 'dua') return `/dua/${subject.routine}`;
  if (subject.kind === 'kahf') return `/read?page=${subject.page}`;
  return '/';
}

/**
 * Anything this app has ever scheduled, including the bare repeating ids from
 * before there was a queue.
 *
 * The reconcile cancels everything matching this that is not in the current
 * plan, which is how an install upgrading from the old scheme sheds its repeats
 * — and how a restored backup stops firing the previous install's reminders.
 */
export function isReminderIdentifier(identifier: string): boolean {
  return (
    identifier.startsWith(APP_REMINDER_PREFIX) ||
    identifier.startsWith(CATEGORY_REMINDER_PREFIX) ||
    identifier.startsWith(DUA_REMINDER_PREFIX) ||
    identifier.startsWith(KAHF_REMINDER_PREFIX) ||
    // Adhan alerts: planned in `prayer.ts`, cancelled by the same reconcile.
    identifier.startsWith(PRAYER_ALERT_PREFIX)
  );
}

/**
 * A subject with one time keeps the id it always had; with several, each time
 * is told apart by `#HHMM`. The prefix is the same either way, so the
 * reconcile still recognises — and clears — every one of them.
 */
function identifierFor(subject: ReminderSubject, day: DayStr, time?: ReminderTime): string {
  const base = `${reminderPrefix(subject)}@${day}`;
  return time ? `${base}#${formatReminderTime(time).replace(':', '')}` : base;
}

/**
 * What today can actually ask of this subject, in pages.
 *
 * **The target is capped by what the range has left, and that cap is the whole
 * of this fix.** A forty-a-day target twenty-one pages from the end of a range
 * asks for pages that do not exist, so `pagesToday >= goal` could never come
 * true, so today's slot was never dropped — and the phone rang every evening of
 * a range that was being read faithfully every morning. Reported on device:
 * *"when i have read the category it doesn't than do notification"*. Tracking
 * already caps the same number where it prints it (see `todayLeft` in
 * `pace.ts`); the reminder was the one place still working from the raw goal.
 *
 * 0 means no amount was named, which is a different rule and not a smaller one
 * — see `settledToday`.
 */
export function todayTarget({ subject, remaining }: ReminderSource): number {
  if (subject.kind !== 'category' || subject.dailyGoal <= 0) return 0;
  if (remaining === undefined) return subject.dailyGoal;
  return Math.min(subject.dailyGoal, Math.max(0, remaining));
}

/**
 * Whether today's reading for this subject is already done.
 *
 * A category with a pages-a-day target is settled by that number — as much of
 * it as the range still holds, per `todayTarget`. Without one, any page at all
 * settles it, because "some" is the only target that was ever named. The
 * app-wide reminder takes the second rule over the whole day's reading: it
 * never asked for an amount, so it cannot hold anyone to one.
 *
 * A fractional target settles on the page that passes it. Half a page a day is
 * kept by reading a page, because a page is the smallest thing this app can
 * record — see `src/lib/target.ts`.
 */
export function settledToday(source: ReminderSource): boolean {
  const target = todayTarget(source);
  if (target > 0) return source.pagesToday >= target;
  /*
   * A category read on chosen weekdays, with no target, is settled by its
   * range rather than by a page. It starts the range again on each of its days
   * (al-Kahf every Friday, 2026-10-24), so the range *is* the day's reading:
   * one page of the surah must not quiet the rest of Friday's reminders.
   */
  if (source.subject.kind === 'category' && source.weekdays && source.remaining !== undefined) {
    return source.remaining === 0;
  }
  return source.pagesToday > 0;
}

/**
 * Whether this subject has run out of range to be reminded about.
 *
 * A category whose every page is covered has nothing to be asked for until its
 * owner starts another round, and "read your forty pages" against a full bar is
 * the reminder that teaches people to turn reminders off. Today already offers
 * the next round; this simply stops the phone ringing in the meantime.
 *
 * Only ever true for a category — the app-wide reminder is about the day, not
 * about a range.
 */
export function rangeFinished({ subject, remaining, weekdays }: ReminderSource): boolean {
  // Never for a weekday category: its range starts again on its next day, so
  // finishing it settles today and leaves next week's reminders standing. Were
  // they dropped, next Friday would ring only if the app had been opened that
  // morning to turn the round over.
  return subject.kind === 'category' && remaining === 0 && !weekdays;
}

/** The local instant `HH:MM` falls at on a given calendar day. */
export function reminderInstant(day: DayStr, time: ReminderTime): Date {
  const d = parseDay(day);
  d.setHours(time.hour, time.minute, 0, 0);
  return d;
}

/** A reminder this close before an adhan or iqama, or this soon after, waits until it is over. */
const BEFORE_RING_MS = 60_000;
export const AFTER_RING_MS = 5 * 60_000;

/**
 * Moved off the adhan. The evening routine "at Asr" chimed on the adhan's own
 * second (his report, 2026-12-25: "it should be adhan only"), and any reminder
 * can land on one, since the prayer times move through the year.
 */
export function clearOfRings(at: Date, rings: readonly number[]): Date {
  let ms = at.getTime();
  for (const ring of [...rings].sort((a, b) => a - b)) {
    if (ms > ring - BEFORE_RING_MS && ms < ring + AFTER_RING_MS) ms = ring + AFTER_RING_MS;
  }
  return ms === at.getTime() ? at : new Date(ms);
}

/**
 * The queue as it should stand right now.
 *
 * Today is the only day that can be dropped, and there are two reasons to drop
 * it: the reading is done, or the moment has already gone by. The second matters
 * as much as the first — a one-shot alarm for a time in the past does not
 * quietly expire, it fires the instant it is scheduled, so an app opened at nine
 * in the evening would ring on launch for its eight o'clock reminder every
 * single time.
 *
 * Days after today are never dropped. Nothing has been read on them yet, and
 * guessing that it will be is not the app's business.
 *
 * A subject whose range is finished is dropped **entirely** rather than for
 * today — see `rangeFinished`. It comes back the moment another round starts,
 * because the reconcile runs then like it runs after everything else.
 */
export function planReminders({
  sources,
  today,
  now,
  horizonDays = HORIZON_DAYS,
  maxScheduled = MAX_SCHEDULED,
  rings = [],
}: {
  sources: readonly ReminderSource[];
  today: DayStr;
  now: Date;
  horizonDays?: number;
  maxScheduled?: number;
  /** When the adhan and iqama sound, those of the last few minutes included. */
  rings?: readonly number[];
}): PlannedReminder[] {
  /*
   * A finished range keeps one slot, and only if something has gone quiet.
   *
   * It used to be dropped outright, which was right while the only thing a
   * reminder could say was "read your forty pages" — against a full bar that is
   * the notification that teaches people to switch notifications off. But a
   * finished range is exactly where pages *do* go quiet: nothing is left to
   * cover, so nothing brings you back, and the whole round sits decaying until
   * you happen to open the app.
   *
   * So it is today's slot or nothing. Not the horizon: the count is only true
   * today (see `PlannedReminder.due`), and a fortnight of alarms about a range
   * with nothing to read in it is the nagging this rule was written to stop.
   * `settledToday` still applies on top — read anything today and the slot goes,
   * the same as for everyone else.
   */
  const wanted = sources
    .map((s) => ({ source: s, times: s.timesOn ? s.timesOn(today) : parseReminderTimes(s.remindAt) }))
    .filter((s) => s.times.length > 0)
    .map((s) => ({ ...s, finished: rangeFinished(s.source) }))
    .filter(({ source, finished }) => !finished || (source.due ?? 0) > 0);
  if (!wanted.length) return [];

  // Shared out by alarms a day, not by subjects: three times a day is three
  // alarms a day, and counting it as one would let it take the whole queue.
  const daily = wanted.filter(({ source }) => !source.weekdays).reduce((n, { times }) => n + times.length, 0);
  const depth = Math.max(
    MIN_HORIZON_DAYS,
    Math.min(horizonDays, Math.floor(maxScheduled / Math.max(1, daily))),
  );

  const plan: PlannedReminder[] = [];
  for (const { source, times, finished } of wanted) {
    const weekdays = source.weekdays;
    const several = times.length > 1;
    const skipToday = settledToday(source);
    const target = todayTarget(source);
    // Rounded up: a target of half a page asks for the page, because a page is
    // the unit the reminder can name and the unit the reader can record.
    const left = Math.max(0, Math.ceil(target - source.pagesToday));
    // One day for a finished range, the full horizon for everyone else.
    // A weekly subject looks the whole horizon ahead; see `weekdays`.
    for (let i = 0; i < (finished ? 1 : weekdays ? horizonDays : depth); i += 1) {
      const day = addDays(today, i);
      if (weekdays && !weekdays.includes(parseDay(day).getDay())) continue;
      if (i === 0 && skipToday) continue;
      for (const time of source.timesOn && i > 0 ? source.timesOn(day) : times) {
        const at = clearOfRings(reminderInstant(day, time), rings);
        if (i === 0 && at.getTime() <= now.getTime()) continue;
        plan.push({
          identifier: identifierFor(source.subject, day, several ? time : undefined),
          subject: source.subject,
          day,
          at,
          pages: i === 0 ? left : Math.ceil(target),
          // Today only. See `PlannedReminder.due` for why a count worked out now
          // may not be spoken on an alarm a fortnight out.
          due: i === 0 ? (source.due ?? 0) : 0,
        });
      }
    }
  }
  return plan;
}
