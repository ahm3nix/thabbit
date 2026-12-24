import { pagesToMoveEarlier, type DayPage } from '../earlier';

const p = (page: number, firstId: number, timed = false): DayPage => ({ page, firstId, timed });

describe('pagesToMoveEarlier', () => {
  it('keeps the timed pages and moves the typed-in ones first', () => {
    const pages = [p(10, 5, true), p(1, 1), p(2, 2), p(11, 6, true), p(3, 3)];
    expect(pagesToMoveEarlier(pages, 2).sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });

  it('moves the earliest logged first among pages of the same kind', () => {
    expect(pagesToMoveEarlier([p(7, 9), p(4, 2), p(5, 3)], 1)).toEqual([4, 5]);
  });

  it('reaches into timed pages only once the typed-in ones run out', () => {
    expect(pagesToMoveEarlier([p(10, 5, true), p(1, 1)], 0).sort((a, b) => a - b)).toEqual([1, 10]);
  });

  it('moves nothing when keeping as many as there are, or more', () => {
    expect(pagesToMoveEarlier([p(1, 1), p(2, 2)], 2)).toEqual([]);
    expect(pagesToMoveEarlier([p(1, 1), p(2, 2)], 9)).toEqual([]);
  });

  it('treats a negative keep as zero', () => {
    expect(pagesToMoveEarlier([p(1, 1)], -3)).toEqual([1]);
  });
});
