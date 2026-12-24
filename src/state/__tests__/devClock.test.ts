import { msUntilMidnight, refreshToday, useDevClock } from '../devClock';

describe('refreshToday', () => {
  afterEach(() => useDevClock.setState({ realDay: '2026-10-10' }));

  /**
   * The whole of the fix: a screen that subscribed yesterday hears about the
   * new day, rather than waiting for a write to re-render it.
   */
  it('tells subscribers when the calendar day has moved on', () => {
    useDevClock.setState({ realDay: '2026-10-10' });
    const seen: string[] = [];
    const unsubscribe = useDevClock.subscribe((s) => seen.push(s.realDay));
    refreshToday(new Date(2026, 9, 11, 7, 30));
    unsubscribe();
    expect(seen).toEqual(['2026-10-11']);
  });

  it('stays quiet when it is still the same day', () => {
    useDevClock.setState({ realDay: '2026-10-10' });
    const listener = jest.fn();
    const unsubscribe = useDevClock.subscribe(listener);
    refreshToday(new Date(2026, 9, 10, 23, 59));
    unsubscribe();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('msUntilMidnight', () => {
  it('reaches just past the next local midnight', () => {
    const now = new Date(2026, 9, 10, 23, 0, 0, 0);
    expect(msUntilMidnight(now)).toBe(60 * 60_000 + 1000);
  });

  it('is never zero, even at midnight itself', () => {
    expect(msUntilMidnight(new Date(2026, 9, 10, 0, 0, 0, 0))).toBe(24 * 60 * 60_000 + 1000);
  });
});
