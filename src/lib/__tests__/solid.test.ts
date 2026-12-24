import { parseSolid, serializeSolid, withSolid } from '../solid';

describe('solid pages', () => {
  it('round-trips any set of pages', () => {
    const pages = [1, 2, 3, 4, 5, 300, 603, 604];
    expect([...parseSolid(serializeSolid(pages))].sort((a, b) => a - b)).toEqual(pages);
  });

  it('fits the backup cap even with every page marked', () => {
    const all = Array.from({ length: 604 }, (_, i) => i + 1);
    const v = serializeSolid(all);
    expect(v.length).toBeLessThanOrEqual(1000);
    expect(parseSolid(v).size).toBe(604);
  });

  it('reads nothing from a missing or damaged value', () => {
    expect(parseSolid(undefined).size).toBe(0);
    expect(parseSolid('').size).toBe(0);
    expect(parseSolid('zz!').size).toBe(0);
  });

  it('ignores pages that are not in the mushaf', () => {
    expect(parseSolid(serializeSolid([0, -3, 605, 2.5, 7])).size).toBe(1);
  });

  it('switches one page on and off', () => {
    const on = withSolid(undefined, 40, true);
    expect(parseSolid(on).has(40)).toBe(true);
    const both = withSolid(on, 9, true);
    expect([...parseSolid(both)].sort((a, b) => a - b)).toEqual([9, 40]);
    expect([...parseSolid(withSolid(both, 40, false))]).toEqual([9]);
  });
});
