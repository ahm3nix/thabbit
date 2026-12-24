import { DWELL_TICK_MS, tickDwell, type Dwell } from '../dwell';
import { DWELL_MS_PER_PAGE, pagesOnScreen } from '../reading';

const THRESHOLD = DWELL_MS_PER_PAGE;

/** Runs the clock over a queue and reports what landed, in order. */
function run(queue: number[], ms: number, step = DWELL_TICK_MS): number[] {
  let dwell: Dwell = null;
  let left = [...queue];
  const recorded: number[] = [];
  for (let t = 0; t < ms; t += step) {
    const out = tickDwell(dwell, left, step, THRESHOLD);
    dwell = out.dwell;
    if (out.record !== null) {
      recorded.push(out.record);
      left = left.filter((p) => p !== out.record);
    }
  }
  return recorded;
}

describe('tickDwell', () => {
  it('records one page after its own fifteen seconds', () => {
    expect(run([11], THRESHOLD - DWELL_TICK_MS)).toEqual([]);
    expect(run([11], THRESHOLD)).toEqual([11]);
  });

  /**
   * The whole point of the rewrite. Sideways, the user finishes the right-hand
   * page and turns over long before thirty seconds are up — under the old
   * whole-spread timer that recorded *nothing*, and the only way to make a page
   * land was to turn the phone upright first.
   */
  it('lands the leaves of a spread one at a time, in reading order', () => {
    const spread = pagesOnScreen(421, true);
    expect(spread).toEqual([421, 422]);

    // The right-hand leaf is read first, so it is the first to land — and it
    // lands on its own, halfway through what the pair costs.
    expect(run(spread, THRESHOLD)).toEqual([421]);
    expect(run(spread, THRESHOLD * 2)).toEqual([421, 422]);
  });

  it('gives the second leaf nothing until the first has been paid for', () => {
    // Fourteen further seconds after the first landed is still not fifteen.
    expect(run(pagesOnScreen(421, true), THRESHOLD * 2 - DWELL_TICK_MS)).toEqual([421]);
  });

  it('asks the same of a page whichever way the phone is held', () => {
    const single = run([421], THRESHOLD);
    const firstOfSpread = run([421, 422], THRESHOLD);
    expect(single).toEqual(firstOfSpread);
  });

  /**
   * Turning the phone tears the reader's tick down and builds it again with a
   * different queue. The count lives outside it, so the seconds already earned
   * survive — which is the complaint this fixes: the user was rotating to single
   * page *in order to* make a page record, and losing the wait each time.
   */
  it('keeps the seconds already earned when the page stays the same', () => {
    const half: Dwell = { page: 421, ms: THRESHOLD - DWELL_TICK_MS };
    // Same page, now alone on screen because the phone was turned upright.
    expect(tickDwell(half, [421], DWELL_TICK_MS, THRESHOLD).record).toBe(421);
  });

  it('starts again when the reader moves to another page', () => {
    const half: Dwell = { page: 421, ms: THRESHOLD - DWELL_TICK_MS };
    const out = tickDwell(half, [423], DWELL_TICK_MS, THRESHOLD);
    expect(out.record).toBeNull();
    expect(out.dwell).toEqual({ page: 423, ms: DWELL_TICK_MS });
  });

  /** Flicking through to find your place must record nothing at all. */
  it('records nothing when every tick is on a different page', () => {
    let dwell: Dwell = null;
    for (const page of [400, 402, 404, 406, 408, 410]) {
      const out = tickDwell(dwell, [page], DWELL_TICK_MS, THRESHOLD);
      dwell = out.dwell;
      expect(out.record).toBeNull();
    }
  });

  it('has nothing to count when the queue is empty', () => {
    expect(tickDwell(null, [], DWELL_TICK_MS, THRESHOLD)).toEqual({ dwell: null, record: null });
    expect(tickDwell({ page: 11, ms: 9_000 }, [], DWELL_TICK_MS, THRESHOLD).dwell).toBeNull();
  });

  /**
   * A timer that fires late — the process frozen, the device asleep — must not
   * hand over the time that passed while nobody was looking at the page.
   */
  it('will not let a late tick buy more than a tick', () => {
    const out = tickDwell(null, [11], 10 * 60 * 1000, THRESHOLD);
    expect(out.record).toBeNull();
    expect(out.dwell).toEqual({ page: 11, ms: DWELL_TICK_MS });
  });

  it('ignores a clock that steps backwards', () => {
    const out = tickDwell({ page: 11, ms: 5_000 }, [11], -4_000, THRESHOLD);
    expect(out.dwell).toEqual({ page: 11, ms: 5_000 });
  });

  it('takes the same total time however finely it is ticked', () => {
    expect(run([11], THRESHOLD, 250)).toEqual([11]);
    expect(run([11], THRESHOLD - 250, 250)).toEqual([]);
  });
});
