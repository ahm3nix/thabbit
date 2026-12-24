import {
  serializeRuns, openState, parseDoneSet, parseMeta, serializeDoneSet, serializeMeta } from '../readThrough';

describe('read-through', () => {
  it('starts fresh once finished, carries on when stopped half-way', () => {
    expect(openState(10, 10)).toBe('fresh');
    expect(openState(4, 10)).toBe('resume');
    expect(openState(0, 10)).toBe('new');
  });

  it('round-trips the last-read row and refuses junk', () => {
    const m = { at: '2026-10-15T18:40:00.000Z', done: 3, total: 10, stoppedAt: 'ikhlas' };
    expect(parseMeta(serializeMeta(m))).toEqual(m);
    expect(parseMeta(serializeMeta({ ...m, stoppedAt: null }))?.stoppedAt).toBeNull();
    expect(parseMeta('garbage')).toBeNull();
    expect(parseMeta(undefined)).toBeNull();
    expect(serializeMeta({ ...m, done: 99 }).length).toBeLessThan(1000);
  });

  it('keeps the names read as a short list', () => {
    const all = new Set(Array.from({ length: 99 }, (_, i) => i + 1));
    const text = serializeDoneSet(all);
    expect(text.length).toBeLessThan(1000);
    expect(parseDoneSet(text, 99).size).toBe(99);
    expect([...parseDoneSet('3,1,x,200,2', 99)].sort()).toEqual([1, 2, 3]);
  });
});

describe('serializeRuns', () => {
  it('writes runs and reads them back', () => {
    const set = new Set([1, 2, 3, 7, 9, 10]);
    expect(serializeRuns(set)).toBe('1-3,7,9-10');
    expect(parseDoneSet('1-3,7,9-10', 20)).toEqual(set);
  });
  it('ignores a run past the end, and nonsense', () => {
    expect(parseDoneSet('1-99,x-2,4', 10)).toEqual(new Set([4]));
  });
  it('never passes what a backup allows', () => {
    const odd = new Set(Array.from({ length: 571 }, (_, i) => i * 2 + 1));
    expect(serializeRuns(odd).length).toBeLessThanOrEqual(1000);
  });
});
