import type { DayStr } from './dates';
import type { Item, Session, SessionKey } from './duaContent';

/**
 * The ruqyah routines' counts, targets and reminders, as they are kept in the
 * settings table — parsed and written here so none of it needs a device.
 *
 * **One short row per routine, not one JSON row for everything.** A backup
 * refuses any settings value over a thousand characters, and a restore that
 * refuses one row refuses the whole file. Four rows of a few dozen characters
 * each can never get near that; one row holding every count, target and time
 * one day could.
 *
 *   dua_counts_<routine>   2026-09-26|ikhlas=3,falaq=3
 *   dua_targets            ill.fatiha=7,ill.arqika=1
 *   dua_remind_<routine>   06:00          (absent means off)
 *
 * A daily routine's counts carry the day they were made on, and read as empty
 * on any other day: that is what "counts clear at midnight" means, with no job
 * that has to run at midnight to make it true. The routine for someone who is
 * ill is not daily — it runs for weeks — so its day is ignored and its counts
 * stay until *Start again*.
 */

export const countsKey = (session: SessionKey) => `dua_counts_${session}`;
export const TARGETS_KEY = 'dua_targets';
export const remindKey = (session: SessionKey) => `dua_remind_${session}`;

export type Counts = Record<string, number>;
/** Keyed `routine.item`, e.g. `ill.fatiha`. */
export type Targets = Record<string, number>;

/** No routine asks for more than a hundred; this only stops a garbled row becoming a huge number. */
const MAX_COUNT = 999;
const ID = /^[a-z0-9]+$/;

function parsePairs(text: string, key: RegExp): Record<string, number> {
  const out: Record<string, number> = {};
  for (const pair of text.split(',')) {
    const eq = pair.indexOf('=');
    if (eq < 1) continue;
    const k = pair.slice(0, eq);
    const n = Number(pair.slice(eq + 1));
    if (!key.test(k) || !Number.isInteger(n) || n < 0 || n > MAX_COUNT) continue;
    out[k] = n;
  }
  return out;
}

function writePairs(values: Record<string, number>): string {
  return Object.entries(values)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${k}=${n}`)
    .join(',');
}

/**
 * A routine's counts as they stand today. A row from an earlier day is an empty
 * routine for a daily one; anything unreadable is empty too, never an error —
 * the worst a bad row can do is lose a morning's taps.
 */
export function parseCounts(value: string | undefined, daily: boolean, today: DayStr): Counts {
  if (!value) return {};
  const bar = value.indexOf('|');
  if (bar < 0) return {};
  if (daily && value.slice(0, bar) !== today) return {};
  return parsePairs(value.slice(bar + 1), ID);
}

export function serializeCounts(today: DayStr, counts: Counts): string {
  return `${today}|${writePairs(counts)}`;
}

export function parseTargets(value: string | undefined): Targets {
  return value ? parsePairs(value, /^[a-z]+\.[a-z0-9]+$/) : {};
}

export function serializeTargets(targets: Targets): string {
  return writePairs(targets);
}

/**
 * How many times, for one item. A chosen count only stands if the text allows
 * it — a target restored from a backup of some other version cannot turn
 * "three times" into "four".
 */
export function targetOf(targets: Targets, session: SessionKey, item: Item): number {
  const chosen = targets[`${session}.${item.id}`];
  return chosen !== undefined && item.choices?.includes(chosen) ? chosen : item.n;
}

/** Taps so far, never more than the target: a count past it would read as more done than asked. */
export function countOf(counts: Counts, targets: Targets, session: SessionKey, item: Item): number {
  return Math.min(counts[item.id] ?? 0, targetOf(targets, session, item));
}

export function isItemDone(counts: Counts, targets: Targets, session: SessionKey, item: Item): boolean {
  return countOf(counts, targets, session, item) >= targetOf(targets, session, item);
}

export function itemsDone(counts: Counts, targets: Targets, key: SessionKey, session: Session): number {
  return session.items.filter((it) => isItemDone(counts, targets, key, it)).length;
}

/** The first item still to do, for moving on once one finishes — the way the reader turns a page. */
export function nextUnfinished(
  counts: Counts,
  targets: Targets,
  key: SessionKey,
  session: Session,
): Item | undefined {
  return session.items.find((it) => !isItemDone(counts, targets, key, it));
}

/** One more tap. Past the target it is refused and the caller says so, rather than counting silently. */
export function tap(counts: Counts, targets: Targets, session: SessionKey, item: Item): Counts | null {
  const c = counts[item.id] ?? 0;
  if (c >= targetOf(targets, session, item)) return null;
  return { ...counts, [item.id]: c + 1 };
}

export function untap(counts: Counts, targets: Targets, session: SessionKey, item: Item): Counts {
  const c = countOf(counts, targets, session, item);
  return { ...counts, [item.id]: Math.max(0, c - 1) };
}

/** Which daily routine the time of day points at: morning until noon, evening until eight, then sleep. */
/**
 * Which routine Today offers, by the day's own prayers when a place is set.
 *
 * It went by the clock alone — morning until noon, evening until eight — which
 * offered the evening adhkar three hours before Asr in winter and put "before
 * sleeping" up while Isha was still to come. Found in the 2026-10-16 sweep. The
 * adhkar are timed by the prayers: the morning's after Fajr, the evening's
 * after Asr, and sleeping's once the day's prayers are done.
 */
export function routineFor(now: Date, day: { fajr: Date; asr: Date; isha: Date } | null): SessionKey {
  if (!day) return routineForHour(now.getHours());
  const t = now.getTime();
  if (t < day.fajr.getTime() || t >= day.isha.getTime()) return 'sleep';
  return t < day.asr.getTime() ? 'morning' : 'evening';
}

export function routineForHour(hour: number): SessionKey {
  return hour < 12 ? 'morning' : hour < 20 ? 'evening' : 'sleep';
}

/**
 * A routine reminder's value when it rings at Asr instead of a fixed time (his ask,
 * 2026-12-06: the evening ruqyah "rings at Asr prayer, its timing comes at Asr").
 * Without a prayer place it rings at the evening's default time.
 */
export const REMIND_AT_ASR = 'asr';

/**
 * What a saved reminder means now. The evening ruqyah is tied to Asr (his ask,
 * 2026-12-22), so a clock time saved before that rings at Asr too; off stays off.
 */
export function remindValue(key: SessionKey, saved: string | undefined): string | undefined {
  return key === 'evening' && saved ? REMIND_AT_ASR : saved || undefined;
}

/** When a reminder is first switched on, before anybody has chosen a time. */
export const DEFAULT_REMIND: Record<SessionKey, string> = {
  morning: '06:00',
  evening: '16:30',
  sleep: '22:30',
  // Never offered — the routine for someone ill is not daily — but typed in so no caller has to cast.
  ill: '09:00',
};
