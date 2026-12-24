import { serializeLatest } from '../serializeLatest';

/** A job whose completion the test controls. */
function controllable() {
  const calls: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  let started = 0;
  let running = 0;
  let maxConcurrent = 0;
  const work = () => {
    started++;
    running++;
    maxConcurrent = Math.max(maxConcurrent, running);
    return new Promise<void>((resolve, reject) => {
      calls.push({
        resolve: () => {
          running--;
          resolve();
        },
        reject: (e) => {
          running--;
          reject(e);
        },
      });
    });
  };
  return {
    work,
    get started() {
      return started;
    },
    get maxConcurrent() {
      return maxConcurrent;
    },
    finish: (i = 0) => calls[i].resolve(),
    fail: (i = 0, e: unknown = new Error('boom')) => calls[i].reject(e),
  };
}

const tick = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

describe('serializeLatest', () => {
  it('never runs two jobs at once', async () => {
    const c = controllable();
    const run = serializeLatest(c.work);

    void run();
    await tick();
    void run();
    void run();
    await tick();

    expect(c.started).toBe(1);
    expect(c.maxConcurrent).toBe(1);

    c.finish(0);
    await tick();

    expect(c.started).toBe(2);
    expect(c.maxConcurrent).toBe(1);
  });

  /**
   * The point of coalescing. Every reconcile reads the whole table, so ten
   * requests during one run need one more run, not ten.
   */
  it('collapses many requests during a run into exactly one re-run', async () => {
    const c = controllable();
    const run = serializeLatest(c.work);

    void run();
    await tick();
    for (let i = 0; i < 10; i++) void run();
    await tick();

    expect(c.started).toBe(1);

    c.finish(0);
    await tick();
    expect(c.started).toBe(2);

    c.finish(1);
    await tick();
    // Nothing further was queued behind the second run.
    expect(c.started).toBe(2);
  });

  /**
   * The guarantee callers depend on: a run that starts *after* your call will
   * see whatever you just wrote. A request arriving mid-run must therefore
   * cause another run, never be dropped into the one already going.
   */
  it('always runs again for a request that arrives mid-run', async () => {
    const c = controllable();
    const run = serializeLatest(c.work);

    void run();
    await tick();
    const later = run();
    await tick();
    expect(c.started).toBe(1);

    c.finish(0);
    await tick();
    expect(c.started).toBe(2);

    c.finish(1);
    await later;
    expect(c.started).toBe(2);
  });

  it('keeps working after a job rejects', async () => {
    const c = controllable();
    const run = serializeLatest(c.work);

    const first = run();
    await tick();
    c.fail(0);
    // The chain must not stay rejected, or every later call inherits it.
    await expect(first).resolves.toBeUndefined();

    void run();
    await tick();
    expect(c.started).toBe(2);
    c.finish(1);
    await tick();
  });

  it('runs again for a call made after everything has settled', async () => {
    const c = controllable();
    const run = serializeLatest(c.work);

    const first = run();
    await tick();
    c.finish(0);
    await first;

    void run();
    await tick();
    expect(c.started).toBe(2);
  });
});
