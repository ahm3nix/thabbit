/**
 * What to change in Android's queue so it matches the plan — and nothing more.
 *
 * Pure, so the rules can be tested without expo-notifications.
 *
 * **Why this exists.** The reconcile used to cancel every reminder the app had
 * queued and then schedule the whole plan again, one call at a time, with the
 * adhan alerts last. expo-notifications drops a one-shot trigger whose moment
 * has passed (`DateTrigger.nextTriggerDate` answers null and the request is
 * removed), so an alarm that fell due in the second or two between the cancel
 * and its own re-schedule was never delivered. The reconcile runs on every
 * return to the app and a few seconds after every page read, so reading or
 * opening the app around prayer time lost the adhan. Reported 2026-10-16:
 * "sometimes prayer notification not played on prayer time".
 *
 * Now nothing is cancelled to be put back:
 *
 *  - An item already queued with the same moment and the same words is left
 *    exactly as it is. Most reconciles change nothing, and now cost nothing.
 *  - An item that changed is scheduled again under the same identifier, which
 *    replaces it in place — there is never a moment it is not queued.
 *  - Only identifiers the plan no longer wants are cancelled.
 *  - **Anything due within `GRACE_MS`, or already past, is never touched.** It
 *    is about to ring or has rung; a one-shot clears itself once delivered.
 */

export const GRACE_MS = 60_000;

export type Queued = {
  identifier: string;
  /** Epoch ms of a one-shot trigger; null when the trigger is not a date (an old repeat). */
  at: number | null;
  title?: string;
  body?: string;
  /** The channel it rings on — the voice changes with the man/woman answer. */
  channel?: string;
};

export type Wanted = { identifier: string; at: number; title: string; body: string; channel?: string };

export function reconcile<W extends Wanted>(
  queued: readonly Queued[],
  wanted: readonly W[],
  now: number,
): { schedule: W[]; cancel: string[] } {
  const imminent = (q: Queued) => q.at !== null && q.at <= now + GRACE_MS;
  const byId = new Map(queued.map((q) => [q.identifier, q]));
  const wantedIds = new Set(wanted.map((w) => w.identifier));

  const schedule = wanted.filter((w) => {
    const q = byId.get(w.identifier);
    if (!q) return w.at > now;
    if (imminent(q)) return false;
    return q.at !== w.at || q.title !== w.title || q.body !== w.body || (q.channel ?? '') !== (w.channel ?? '');
  });

  const cancel = queued
    .filter((q) => !wantedIds.has(q.identifier) && !imminent(q))
    .map((q) => q.identifier);

  return { schedule, cancel };
}
