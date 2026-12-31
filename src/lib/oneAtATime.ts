/**
 * Runs jobs strictly one after another, in the order they were asked for.
 *
 * For `transaction()` in `src/db/client.ts`. Two saves that began at the same
 * moment both sent BEGIN on the one connection: the second failed, and its
 * clean-up ROLLBACK undid the *first* one's work half-way — a restore could be
 * left holding old and restored rows together (audit, 2026-12-31).
 *
 * Not `serializeLatest`: that one drops repeated requests, and no save may be
 * dropped. A job that fails reports to its own caller and the next still runs.
 *
 * **A job must never wait for another job in the same queue** — it would wait
 * for ever. `src/db/__tests__/transactionNesting.test.ts` holds the database
 * code to that.
 */
export function oneAtATime(): <T>(job: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return (job) => {
    const run = tail.then(job);
    tail = run.catch(() => undefined);
    return run;
  };
}
