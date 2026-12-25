import { and, asc, between, eq, sql } from 'drizzle-orm';

import { inSpans, spansProgress } from '@/lib/bookmark';
import { DAILY_SESSIONS, SESSIONS } from '@/lib/duaContent';
import { countsKey, DEFAULT_REMIND, itemsDone, parseCounts, parseTargets, remindKey, REMIND_AT_ASR, remindValue, TARGETS_KEY } from '@/lib/duaRoutine';
import { iqamaAt, parseIqama, PRAYER_IQAMA_KEY, PRAYER_LOC_KEY, PRAYER_MADHAB_KEY, PRAYER_METHOD_KEY, prayerDay } from '@/lib/prayer';
import type { DayStr } from '@/lib/dates';
import { parseReminderTime, type ReminderTime } from '@/lib/reminderTime';
import { surahPages } from '@/lib/mushafNav';
import { FRIDAY, type ReminderSource } from '@/lib/reminderPlan';
import { spansOf } from '@/lib/range';
import { parseDays } from '@/lib/weekdays';
import { serializeLatest } from '@/lib/serializeLatest';
import { needsRevising, type ScheduleRow } from '@/lib/strength';
import { today } from '@/state/devClock';
import { useFeaturePrefs } from '@/state/featurePrefs';

import { coveredPagesQuery } from './bookmark';
import { allRangesQuery, rangesByCategory } from './categories';
import { db } from './client';
import { earnedTodayByCategory } from './credit';
import { SETTING_KAHF_REMIND, SETTING_REMINDER_ON } from './seed';
import { categories, categoryRanges, pageState, reviews, type CategoryRange } from './schema';
import { prayerAlertConfig, prayerAlertWhich, prayerConfigFrom } from './prayer';
import { getSetting, putSetting } from './settings';

/**
 * Puts the scheduled reminders back in step with the database.
 *
 * The join between the two halves, kept in its own file so that importing
 * `src/db/categories.ts` does not drag expo-notifications — and its push
 * registration — into every screen that merely lists categories.
 *
 * Called at boot, on every return from the background, and after anything that
 * could invalidate a reminder: saving or removing a category, changing the app's
 * language, restoring a backup, and — since reminders now stand down for a day
 * that is already done — **reading a page**. It reads the whole table rather
 * than taking a patch, because `syncReminders` reconciles: a row that has
 * stopped wanting a reminder is as much a change as one that has started.
 *
 * **The notifications module is imported at the point of use.** Importing
 * `expo-notifications` registers push listeners as a side effect of the import
 * itself, and this function's callers include `Boot` — a static import would do
 * that work before the first frame, on every launch, for a feature most users
 * will never switch on.
 *
 * Never throws into its caller. A phone that has refused notifications, or an
 * Android build where scheduling fails, must not stop the app from starting, a
 * category from saving, or a page from being logged.
 */
async function runReminderSync(): Promise<void> {
  try {
    const { hasLegacyAppReminder, syncReminders } = await import('@/lib/reminders');
    await adoptLegacyReminderState(hasLegacyAppReminder);
    // The prayers ring from the native alarm clock where it is built in; the
    // expo queue then carries no adhan, and sheds any it still holds.
    const { syncPrayerAlarms } = await import('./prayerAlarms');
    const rings = await syncPrayerAlarms().catch(() => false as const);
    await syncReminders(
      await reminderSources(),
      rings ? null : await prayerAlertConfig().catch(() => null),
      await prayerAlertWhich().catch(() => undefined),
      rings || [],
    );
  } catch {
    // Nothing to report to: this runs on the way past, from boot and from a save
    // that has already succeeded. The reminder is missing, which the switch in
    // the editor still shows as on — the next save, launch or page tries again.
  }
}

/**
 * **One at a time.** `syncReminders` cancels every scheduled notification and
 * then queues the plan again, so two of these interleaved can undo each other:
 * cancel, cancel, schedule, schedule leaves every reminder queued twice, and
 * cancel, schedule, cancel leaves a day silent.
 *
 * The callers really do overlap. `Boot` chains one off the language load while
 * its `AppState` listener fires another the moment the app becomes active — both
 * on a cold start that comes straight to the foreground. Restoring a backup
 * starts one, and the categories screen can save into the middle of it. The
 * reader's debounced sync can land during any of the above.
 *
 * `serializeLatest` also collapses a burst into a single re-run, which is right
 * here because every run does the same thing: read the whole table and reconcile
 * against it. What it preserves is the only guarantee callers need — a run that
 * starts after your write will see it.
 */
export const syncRemindersFromDb = serializeLatest(runReminderSync);

/**
 * Writes down whether the app-wide reminder was on, once, for installs that
 * upgraded from the scheme where nothing was written down.
 *
 * The switch used to be its own record: a repeating alarm sat in Android's queue
 * whether or not the app ever ran again, so "is it on" was answerable by asking
 * what was queued. The queue is refilled by the app now, and an empty one means
 * *off* or *not yet filled* — indistinguishable at boot. So the flag is a row.
 *
 * This is the one moment the old answer is still available. It has to run before
 * the reconcile, because the reconcile is what clears the old alarm away.
 * Afterwards the row exists and this does nothing for the life of the install.
 */
async function adoptLegacyReminderState(hasLegacy: () => Promise<boolean>): Promise<void> {
  if ((await getSetting(SETTING_REMINDER_ON)) !== undefined) return;
  await putSetting(SETTING_REMINDER_ON, (await hasLegacy()) ? 'on' : 'off');
}

let pendingSync: ReturnType<typeof setTimeout> | null = null;

/**
 * The same sync, coalesced — for callers that fire many times in a row.
 *
 * The reader records a page roughly every fifteen seconds, and each one can be
 * the page that settles the day's target and so takes today's reminder out of
 * the queue. Reconciling on every one of them would cancel and rewrite a
 * fortnight of notifications several times a minute for the whole of a sitting.
 *
 * Waiting is free here because nothing is watching: the reminder being removed
 * is hours away, and the only deadline is that it happens before the phone next
 * rings. The timer restarts on each call, so a session of reading produces one
 * reconcile a few seconds after the last page rather than one per page.
 */
export function queueReminderSync(delayMs = 5000): void {
  if (pendingSync) clearTimeout(pendingSync);
  pendingSync = setTimeout(() => {
    pendingSync = null;
    void syncRemindersFromDb();
  }, delayMs);
}

/**
 * Every reminder the database is asking for, with the one fact the scheduler
 * cannot work out for itself: how much has already been read today.
 *
 * The day's count is per category and, for the app-wide reminder, over the lot.
 * Distinct pages, matching every other count in the app — reading a page twice
 * is not two pages, and letting it be would let a re-read settle a two-a-day
 * target that has not been met.
 */
export async function reminderSources(): Promise<ReminderSource[]> {
  const date = today();

  const perCategory = await db
    .select({
      categoryId: reviews.categoryId,
      pages: sql<number>`count(distinct ${reviews.page})`,
    })
    .from(reviews)
    .where(and(eq(reviews.date, date), eq(reviews.earlier, false)))
    .groupBy(reviews.categoryId);

  const pagesBy = new Map(perCategory.map((r) => [r.categoryId, r.pages]));

  // The whole day, including pages filed under no category at all — those are
  // still reading, and the app-wide reminder asks about the day rather than
  // about any one list.
  const [total] = await db
    .select({ pages: sql<number>`count(distinct ${reviews.page})` })
    .from(reviews)
    .where(and(eq(reviews.date, date), eq(reviews.earlier, false)));

  const rows = await db
    .select({
      id: categories.id,
      name: categories.name,
      remindAt: categories.remindAt,
      days: categories.days,
      dailyGoal: categories.dailyGoal,
      roundFrom: categories.roundFrom,
    })
    .from(categories);

  const remainingBy = await remainingByCategory(rows);
  const dueBy = await dueByCategory(rows.map((r) => r.id));

  /*
   * Lines read today, for a target that is measured in them.
   *
   * A target under a page is kept by reading a few lines, and a few lines do
   * not make a review row — the page is logged on the day it is finished. So
   * `pagesToday` alone says zero on four days out of five at 0.2 a day, and the
   * phone would ask every evening for work that had just been done, which is
   * exactly the complaint `settledToday` was rewritten to answer. See
   * `earnedTodayByCategory`.
   */
  const earnedBy = await earnedTodayByCategory(date);

  const sources: ReminderSource[] = rows.map((row) => ({
    subject: { kind: 'category', id: row.id, name: row.name, dailyGoal: row.dailyGoal },
    remindAt: row.remindAt,
    pagesToday: (pagesBy.get(row.id) ?? 0) + (earnedBy.get(row.id) ?? 0),
    remaining: remainingBy.get(row.id),
    due: dueBy?.get(row.id),
    // A category read on chosen weekdays rings only on them (2026-10-24).
    weekdays: parseDays(row.days) ?? undefined,
  }));

  /*
   * The app-wide reminder needs its own on/off flag now.
   *
   * It used to be a repeating alarm, so "is it on" was answerable by asking
   * Android whether one was queued — the schedule was the state. A queue that
   * has to be refilled on every launch cannot answer that: an empty queue means
   * *either* switched off *or* not yet filled, and boot cannot tell the two
   * apart. So the switch is written down.
   */
  // Gone on 2026-10-16: "daily reminder remove — everything has its own
  // reminder". Each category, routine and prayer rings for itself, so one more
  // asking whether anything at all was read was a second voice saying the
  // same. The source stays, with no time, so the reconcile clears any already
  // queued on a phone that had it on.
  const remindAt = null;
  // Lines count here too: the app-wide reminder asks whether anything was read
  // today, and a day of lines is a day read. It rang anyway before 2026-09-30.
  const linesToday = [...earnedBy.values()].reduce((sum, n) => sum + n, 0);
  sources.push({ subject: { kind: 'app' }, remindAt, pagesToday: (total?.pages ?? 0) + linesToday });

  /*
   * The ruqyah routines, when the Du'a extra is on. A time in `dua_remind_<k>`
   * is the reminder being on; no row, or an empty one, is off. A routine
   * finished today settles today's slot, like a page read settles the
   * app-wide one.
   */
  if (useFeaturePrefs.getState().features.dua) {
    const targets = parseTargets(await getSetting(TARGETS_KEY));
    for (const key of DAILY_SESSIONS) {
      const at = remindValue(key, await getSetting(remindKey(key)));
      if (!at) continue;
      const s = SESSIONS[key];
      const done = itemsDone(parseCounts(await getSetting(countsKey(key)), true, date), targets, key, s);
      const total = s.items.length;
      sources.push({
        subject: { kind: 'dua', routine: key as 'morning' | 'evening' | 'sleep', done, total },
        remindAt: at,
        pagesToday: done >= total ? 1 : 0,
        ...(at === REMIND_AT_ASR ? { timesOn: await asrTimes(DEFAULT_REMIND[key]) } : {}),
      });
    }
  }

  /*
   * Surah al-Kahf on Fridays. A time in `kahf_remind` is the reminder being on.
   * Read every page of the surah today, in any category, and today's slot goes
   * — the same "already done" rule as everything else.
   */
  const kahfAt = await getSetting(SETTING_KAHF_REMIND);
  const kahf = surahPages(18);
  if (kahfAt && kahf) {
    const [read] = await db
      .select({ pages: sql<number>`count(distinct ${reviews.page})` })
      .from(reviews)
      .where(and(eq(reviews.date, date), eq(reviews.earlier, false), between(reviews.page, kahf.from, kahf.to)));
    sources.push({
      subject: { kind: 'kahf', page: kahf.from },
      remindAt: kahfAt,
      pagesToday: (read?.pages ?? 0) >= kahf.to - kahf.from + 1 ? 1 : 0,
      weekdays: [FRIDAY],
    });
  }

  return sources;
}

/**
 * Pages of its own range each category has left to cover this round.
 *
 * The one fact the scheduler could not previously see, and the reason a
 * reminder could ask for forty pages of a range with twenty-one in it — see
 * `todayTarget` in `reminderPlan.ts` for what that cost.
 *
 * Computed exactly as Tracking computes it, and deliberately through the same
 * two functions: `spansOf` (no ranges means the whole mushaf, not nothing) and
 * `spansProgress` (a page counts once, however many overlapping ranges hold it
 * and however often it was read). Anything else here would be a second
 * definition of "how far through this am I", and the screen and the phone would
 * eventually disagree about it in front of the user.
 *
 * **Only for categories that want a reminder.** For everything else this is
 * work with nowhere to go, and reconciling happens after every page read.
 */
async function remainingByCategory(
  rows: readonly { id: number; remindAt: string | null; roundFrom: number }[],
): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const wanted = rows.filter((r) => r.remindAt !== null);
  if (!wanted.length) return out;

  const rangeRows = await db
    .select()
    .from(categoryRanges)
    .orderBy(asc(categoryRanges.sortOrder), asc(categoryRanges.id));
  const rangesBy = new Map<number, CategoryRange[]>();
  for (const r of rangeRows) {
    const list = rangesBy.get(r.categoryId);
    if (list) list.push(r);
    else rangesBy.set(r.categoryId, [r]);
  }

  // One query for every category at once. `latestId` against the category's own
  // `roundFrom` is what makes rounds work here — the same comparison Today
  // makes, for the same reason it cannot be done in SQL: each row is measured
  // against a different watermark.
  const covered = await coveredPagesQuery;
  const roundOf = new Map(rows.map((r) => [r.id, r.roundFrom]));
  const thisRound = new Map<number, number[]>();
  for (const row of covered) {
    if (row.categoryId === null) continue;
    if (row.latestId <= (roundOf.get(row.categoryId) ?? 0)) continue;
    const list = thisRound.get(row.categoryId);
    if (list) list.push(row.page);
    else thisRound.set(row.categoryId, [row.page]);
  }

  for (const row of wanted) {
    const spans = spansOf(rangesBy.get(row.id) ?? []);
    out.set(row.id, spansProgress(spans, thisRound.get(row.id) ?? []).remaining);
  }
  return out;
}

/**
 * Pages of each category's range that have gone past their due date.
 *
 * The second reason to open the app, and the one `remaining` cannot express: a
 * finished range has nothing left to cover and can still have forty pages that
 * have quietly slipped. See `src/lib/strength.ts`.
 *
 * **Null when the strength extra is off**, and null is not zero — off means the
 * app is not tracking the answer, and a reminder saying "0 pages have gone
 * quiet" would be an assertion it has no business making. The plan treats
 * `undefined` as nothing to say.
 *
 * Scoped per category through that category's own ranges, and per *vision*
 * through the schedule table's key, so a page weak from memory does not become
 * a reason to reopen a reading-with-sight list.
 */
async function dueByCategory(ids: readonly number[]): Promise<Map<number, number> | null> {
  if (!useFeaturePrefs.getState().features.strength) return null;
  if (!ids.length) return new Map();

  const date = today();
  const [schedules, rangeRows, visionRows] = await Promise.all([
    db
      .select({
        page: pageState.page,
        vision: pageState.vision,
        lastDate: pageState.lastDate,
        halfLife: pageState.halfLife,
        lapses: pageState.lapses,
        dueDate: pageState.dueDate,
      })
      .from(pageState),
    allRangesQuery,
    db.select({ id: categories.id, vision: categories.vision }).from(categories),
  ]);

  const byVision = new Map<string, typeof schedules>();
  for (const row of schedules) {
    const list = byVision.get(row.vision);
    if (list) list.push(row);
    else byVision.set(row.vision, [row]);
  }

  const ranges = rangesByCategory(rangeRows);
  const visionOf = new Map(visionRows.map((r) => [r.id, r.vision]));
  const out = new Map<number, number>();
  for (const id of ids) {
    const spans = spansOf(ranges.get(id) ?? []);
    const rows = byVision.get(visionOf.get(id) ?? 'memory') ?? [];
    // `needsRevising` with no cap, because this is a count rather than a list —
    // the same filter the screens use, so the number in the notification and the
    // number on Tracking can never disagree.
    out.set(
      id,
      needsRevising({
        rows: rows as ScheduleRow[],
        today: date,
        inRange: (page) => inSpans(spans, page),
        limit: Number.MAX_SAFE_INTEGER,
      }).length,
    );
  }
  return out;
}

/** Time to pray, after the iqama. */
const AFTER_IQAMA_MS = 15 * 60_000;

/**
 * After the Asr prayer on each day: a quarter of an hour past its iqama, whether
 * or not the adhan is on ("it should be after asr", 2026-12-25; it used to ring
 * with the adhan). No place, and it rings at `fallback` instead.
 */
async function asrTimes(fallback: string): Promise<(day: DayStr) => ReminderTime[]> {
  const values = new Map<string, string | undefined>();
  for (const k of [PRAYER_LOC_KEY, PRAYER_METHOD_KEY, PRAYER_MADHAB_KEY, PRAYER_IQAMA_KEY]) values.set(k, await getSetting(k));
  const config = prayerConfigFrom((k) => values.get(k));
  const iqama = parseIqama(values.get(PRAYER_IQAMA_KEY));
  const fixed = parseReminderTime(fallback);
  return (day) => {
    if (!config) return fixed ? [fixed] : [];
    const after = new Date(iqamaAt(day, prayerDay(config, day), 'asr', iqama, undefined).getTime() + AFTER_IQAMA_MS);
    return [{ hour: after.getHours(), minute: after.getMinutes() }];
  };
}
