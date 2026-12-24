/**
 * Runs one job at a time, and coalesces everything asked for while it runs into
 * a single re-run.
 *
 * Written for the reminder reconcile, which is the one piece of work in this app
 * that several unrelated things all trigger and that must never overlap with
 * itself. `syncReminders` cancels every scheduled notification and then queues
 * the plan again; two of those interleaved can cancel each other's work. The
 * orders that hurt are easy to reach:
 *
 *   A cancels · B cancels · A schedules · B schedules   → every reminder twice
 *   A cancels · B cancels · B schedules · A cancels …   → a day rings not at all
 *
 * and its callers genuinely do overlap. Boot chains one off the language load
 * while `AppState` fires another the moment the app becomes active; restoring a
 * backup starts one and then the categories screen saves and starts another; the
 * reader's debounced sync can land in the middle of any of them.
 *
 * **Coalescing, not queueing.** Every run does the same thing — read the whole
 * table and reconcile against it — so ten requests arriving during one run need
 * exactly one more run, not ten. At most one job is in flight and at most one is
 * waiting; callers arriving while both exist join the waiting one. That keeps
 * the guarantee that matters: whatever the database said *after* your call, some
 * run that started after it will have seen it.
 *
 * Kept free of imports so it can be unit-tested without the notification stack.
 */
export function serializeLatest(work: () => Promise<void>): () => Promise<void> {
  let tail: Promise<void> = Promise.resolve();
  /** How many runs are waiting behind the one in flight. Never more than one. */
  let queued = 0;

  return () => {
    // Someone has already asked for a run that has not started yet. It will see
    // at least as much as this caller wants it to, so join it rather than add
    // another identical pass.
    if (queued >= 1) return tail;

    queued++;
    tail = tail
      .then(
        () => {
          queued--;
          return work();
        },
        () => {
          // The previous run rejected. This one still has to happen, and the
          // chain must not stay rejected or every later call would skip its
          // work and inherit the failure.
          queued--;
          return work();
        },
      )
      .catch(() => {
        // Swallowed on purpose: the caller of a fire-and-forget reconcile has
        // nothing to do with the error, and a rejected `tail` would poison
        // every call after it.
      });
    return tail;
  };
}
