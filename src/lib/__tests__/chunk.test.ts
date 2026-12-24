import { ID_BATCH, chunk } from '../chunk';

describe('chunk', () => {
  it('leaves a list shorter than one batch alone', () => {
    expect(chunk([1, 2, 3], 5)).toEqual([[1, 2, 3]]);
  });

  it('splits exactly on the boundary without a trailing empty batch', () => {
    expect(chunk([1, 2, 3, 4], 2)).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it('keeps the ragged remainder', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('has nothing to do with an empty list', () => {
    expect(chunk([], 10)).toEqual([]);
  });

  it('defaults to ID_BATCH, which fits the whole mushaf in two statements', () => {
    const everyPage = Array.from({ length: 604 }, (_, i) => i + 1);
    const batches = chunk(everyPage);
    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(ID_BATCH);
    expect(batches.flat()).toEqual(everyPage);
  });

  it('refuses a size that would loop forever', () => {
    expect(() => chunk([1, 2], 0)).toThrow(RangeError);
  });
});
