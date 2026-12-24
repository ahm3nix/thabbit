import { translate } from '../i18n';
import { byRecency, formatLastRead, type Wording } from '../lastRead';

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);

describe('byRecency', () => {
  type Row = { name: string; at: string | null };
  const order = (rows: Row[]) => byRecency(rows, (r) => r.at).map((r) => r.name);

  it('puts the most recently read first', () => {
    expect(
      order([
        { name: 'sabaq', at: '2026-08-04T09:00:00Z' },
        { name: 'manzil', at: '2026-08-06T07:30:00Z' },
        { name: 'para', at: '2026-08-05T18:00:00Z' },
      ]),
    ).toEqual(['manzil', 'para', 'sabaq']);
  });

  /**
   * The rule that matters: never-read is not "least recent", so those sink
   * below everything with a time rather than sorting in among them.
   */
  it('sends never-read categories to the end, in the order they were given', () => {
    expect(
      order([
        { name: 'new-one', at: null },
        { name: 'sabaq', at: '2026-08-04T09:00:00Z' },
        { name: 'new-two', at: null },
        { name: 'manzil', at: '2026-08-06T07:30:00Z' },
      ]),
    ).toEqual(['manzil', 'sabaq', 'new-one', 'new-two']);
  });

  it('keeps the given order when nothing has been read', () => {
    expect(
      order([
        { name: 'a', at: null },
        { name: 'b', at: null },
        { name: 'c', at: null },
      ]),
    ).toEqual(['a', 'b', 'c']);
  });

  it('is stable for identical timestamps, so the list does not shuffle', () => {
    const same = '2026-08-06T07:30:00Z';
    expect(
      order([
        { name: 'a', at: same },
        { name: 'b', at: same },
        { name: 'c', at: same },
      ]),
    ).toEqual(['a', 'b', 'c']);
  });

  it('does not reorder the array it was given', () => {
    const rows: Row[] = [
      { name: 'sabaq', at: '2026-08-04T09:00:00Z' },
      { name: 'manzil', at: '2026-08-06T07:30:00Z' },
    ];
    byRecency(rows, (r) => r.at);
    // The live query owns this array; sorting it in place would be reaching
    // into someone else's state.
    expect(rows.map((r) => r.name)).toEqual(['sabaq', 'manzil']);
  });

  it('handles an empty list', () => {
    expect(order([])).toEqual([]);
  });
});

/**
 * The real English translator rather than a stub, so these tests keep guarding
 * the wording as well as the arithmetic — a catalogue edit that broke "3 days
 * ago" would otherwise pass here and only be noticed on a phone.
 */
const en: Wording = { t: (key, vars) => translate('en', key, vars), locale: 'en' };

describe('formatLastRead', () => {
  it('gives the time for something read today', () => {
    const text = formatLastRead(at(2026, 8, 4, 14, 40).toISOString(), en, at(2026, 8, 4, 20, 0));
    // Locale decides 2:40 PM vs 14:40; both name the minute.
    expect(text).toMatch(/40/);
  });

  it('says yesterday', () => {
    expect(formatLastRead(at(2026, 8, 3).toISOString(), en, at(2026, 8, 4))).toBe('yesterday');
  });

  // Late last night and early this morning is nine hours, but it is still
  // yesterday, which is what a person means.
  it('counts calendar days, not 24-hour spans', () => {
    expect(formatLastRead(at(2026, 8, 3, 23, 30).toISOString(), en, at(2026, 8, 4, 7, 0))).toBe(
      'yesterday',
    );
  });

  it('counts days within the week', () => {
    expect(formatLastRead(at(2026, 8, 1).toISOString(), en, at(2026, 8, 4))).toBe('3 days ago');
    expect(formatLastRead(at(2026, 7, 30).toISOString(), en, at(2026, 8, 4))).toBe('5 days ago');
  });

  it('falls back to a date once a week has passed', () => {
    const text = formatLastRead(at(2026, 7, 20).toISOString(), en, at(2026, 8, 4));
    expect(text).not.toMatch(/ago|yesterday/);
    expect(text).toMatch(/20/);
  });

  it('has nothing to say about a category never read', () => {
    expect(formatLastRead(null, en, at(2026, 8, 4))).toBeNull();
  });

  it('refuses a malformed timestamp rather than printing "Invalid Date"', () => {
    expect(formatLastRead('not a date', en, at(2026, 8, 4))).toBeNull();
  });

  // A clock that has drifted, or a backup restored from a device set ahead.
  it('treats a future timestamp as today rather than "-2 days ago"', () => {
    const text = formatLastRead(at(2026, 8, 6, 9, 15).toISOString(), en, at(2026, 8, 4));
    expect(text).not.toMatch(/-/);
    expect(text).toMatch(/15/);
  });
});

describe('stampFor', () => {
  const { stampFor } = jest.requireActual('../lastRead') as typeof import('../lastRead');
  const now = '2026-10-16T07:06:00.000Z';
  const noonOf = (d: string) => {
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y, m - 1, day, 12).toISOString();
  };

  it('is now for reading done today', () => {
    expect(stampFor({ date: undefined, today: '2026-10-16', existing: null, now })).toBe(now);
    expect(stampFor({ date: '2026-10-16', today: '2026-10-16', existing: null, now })).toBe(now);
  });

  it("is yesterday, not this morning, for pages logged as yesterday's", () => {
    expect(stampFor({ date: '2026-10-15', today: '2026-10-16', existing: null, now })).toBe(noonOf('2026-10-15'));
  });

  it('never moves an existing later reading back', () => {
    const later = '2026-10-15T20:00:00.000Z';
    expect(stampFor({ date: '2026-10-14', today: '2026-10-16', existing: later, now })).toBe(later);
  });

  it('leaves it alone for pages read "before today" with no day', () => {
    expect(stampFor({ date: undefined, today: '2026-10-16', existing: 'x', now, earlier: true })).toBe('x');
  });
});
