import { groupFavHadith, type FavGroupItem } from '../hadithFavGroups';

describe('groupFavHadith', () => {
  const CH: Record<string, number> = { 'bukhari_7': 1, 'bukhari_141': 4, 'bukhari_144': 4, 'bukhari_7.1': 1, 'muslim_3': 2 };
  const chapterOf = (i: FavGroupItem) => (i.book === 'nawawi' ? null : CH[`${i.book}_${i.n}`]);

  it('sorts by book, then chapter, then number', () => {
    const items: FavGroupItem[] = [
      { book: 'muslim', n: 3 },
      { book: 'bukhari', n: 144 },
      { book: 'bukhari', n: 7.1 },
      { book: 'bukhari', n: 141 },
      { book: 'nawawi', n: 40 },
      { book: 'bukhari', n: 7 },
      { book: 'nawawi', n: 5 },
    ];
    const g = groupFavHadith(items, chapterOf);
    expect(g.map((b) => b.book)).toEqual(['nawawi', 'bukhari', 'muslim']);
    expect(g[0]).toEqual({ book: 'nawawi', count: 2, chapters: [{ ch: null, items: [{ book: 'nawawi', n: 5 }, { book: 'nawawi', n: 40 }] }] });
    expect(g[1].count).toBe(4);
    expect(g[1].chapters.map((c) => [c.ch, c.items.map((i) => i.n)])).toEqual([
      [1, [7, 7.1]],
      [4, [141, 144]],
    ]);
  });

  it('leaves out a hadith whose chapter is not known yet', () => {
    const g = groupFavHadith([{ book: 'bukhari', n: 999 }, { book: 'bukhari', n: 7 }], chapterOf);
    expect(g).toEqual([{ book: 'bukhari', count: 1, chapters: [{ ch: 1, items: [{ book: 'bukhari', n: 7 }] }] }]);
  });

  it('is empty for nothing starred', () => {
    expect(groupFavHadith([], chapterOf)).toEqual([]);
  });
});
