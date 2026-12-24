import { GRACE_MS, reconcile, type Queued, type Wanted } from '../reminderReconcile';

const now = Date.UTC(2026, 9, 16, 8, 0);
const hour = 3_600_000;
const w = (id: string, at: number, body = 'b'): Wanted => ({ identifier: id, at, title: 't', body });
const q = (id: string, at: number | null, body = 'b'): Queued => ({ identifier: id, at, title: 't', body });

describe('reconcile', () => {
  it('leaves an unchanged queue alone — no calls at all', () => {
    const plan = [w('a', now + hour), w('b', now + 2 * hour)];
    expect(reconcile([q('a', now + hour), q('b', now + 2 * hour)], plan, now)).toEqual({ schedule: [], cancel: [] });
  });

  it('replaces in place when the time or the words change, never cancelling first', () => {
    const r = reconcile([q('a', now + hour), q('b', now + 2 * hour)], [w('a', now + hour + 60_000), w('b', now + 2 * hour, 'new')], now);
    expect(r.schedule.map((x) => x.identifier)).toEqual(['a', 'b']);
    expect(r.cancel).toEqual([]);
  });

  it('cancels only what the plan no longer wants', () => {
    const r = reconcile([q('a', now + hour), q('gone', now + hour)], [w('a', now + hour)], now);
    expect(r.cancel).toEqual(['gone']);
  });

  it('never touches an alarm about to ring, or one already past — the lost adhan', () => {
    const due = now + GRACE_MS - 1;
    const past = now - 5_000;
    // The plan has moved on from both (their time is up), and one has new words.
    const r = reconcile([q('soon', due), q('late', past)], [w('soon', due, 'changed')], now);
    expect(r.schedule).toEqual([]);
    expect(r.cancel).toEqual([]);
  });

  it('adds what is new, but not a moment already past', () => {
    const r = reconcile([], [w('new', now + hour), w('stale', now - 1)], now);
    expect(r.schedule.map((x) => x.identifier)).toEqual(['new']);
  });

  it('cancels an old repeating trigger, which has no date', () => {
    expect(reconcile([q('legacy', null)], [], now).cancel).toEqual(['legacy']);
  });
});
