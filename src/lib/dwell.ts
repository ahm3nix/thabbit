/**
 * How time in front of a page turns into a recorded page.
 *
 * Pure, and out of the reader so jest can exercise it: the reader owns a clock
 * and a database, and neither is needed to state the rule.
 *
 * **One page at a time, in reading order.** A spread used to be one dwell of
 * thirty seconds that recorded both leaves together, which meant finishing the
 * right-hand page and turning over recorded *nothing* — the timer had never got
 * to the end. Now the right-hand leaf takes fifteen seconds of its own and lands
 * on its own; only then does the left one start counting. The two pages of a
 * spread are read one after the other, so they are recorded one after the other,
 * and the wait per page is the same figure whichever way the phone is held.
 */

/** How often the reader adds up the time. Fine enough to land on the second. */
export const DWELL_TICK_MS = 1_000;

/** The page currently accruing time, and how much it has. */
export type Dwell = { page: number; ms: number } | null;

export type DwellTick = {
  /** What to carry into the next tick. */
  dwell: Dwell;
  /** The page that has now been looked at long enough, if any. */
  record: number | null;
};

/**
 * Adds `delta` milliseconds to whichever page is at the front of the queue.
 *
 * `queue` is the pages still to be recorded from what is on screen, in reading
 * order — right-hand leaf first, because that is the one an RTL book is read
 * from. Only the head of it accrues: giving both leaves the clock at once would
 * record two pages off fifteen seconds of evidence, which is the thing the
 * per-page wait exists to prevent.
 *
 * Moving to a different page **restarts the count**, and that is what makes
 * flicking through to find your place record nothing at all. Staying on the same
 * page keeps it — so turning the phone sideways mid-page carries the seconds
 * already earned across, rather than making the user start again for having
 * changed how they are holding it.
 *
 * A negative or absurd `delta` (a device clock stepping backwards, a timer
 * fired late after the process was frozen) is clamped to the tick, so time that
 * passed with the app asleep cannot buy a page.
 */
export function tickDwell(
  current: Dwell,
  queue: readonly number[],
  delta: number,
  threshold: number,
): DwellTick {
  if (!queue.length) return { dwell: null, record: null };

  const page = queue[0];
  const held = current?.page === page ? current.ms : 0;
  const step = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), DWELL_TICK_MS) : 0;
  const ms = held + step;

  if (ms >= threshold) return { dwell: null, record: page };
  return { dwell: { page, ms }, record: null };
}
