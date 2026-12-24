import { BOOKS, type BookId } from './hadith';

/**
 * Starred hadith sorted the way he asked for on 2026-11-22: book, then the
 * book's chapter, then the hadith — "if I make 100 hadith favourite it goes in
 * Sahih Bukhari, then chapters, then hadith". Done when the list is drawn, from
 * the hadith's own book and chapter, so stars made before this (and stars
 * brought back by a restore) sort the same way with nothing migrated.
 *
 * an-Nawawi's forty have no chapters: one group with `ch` null.
 */
export type FavGroupItem = { book: BookId; n: number };
export type FavChapterGroup<T> = { ch: number | null; items: T[] };
export type FavBookGroup<T> = { book: BookId; count: number; chapters: FavChapterGroup<T>[] };

/**
 * `chapterOf` gives a hadith's chapter, or undefined while its row has not
 * been read yet — such a hadith is left out until it has, as the list did.
 * Return null for a book without chapters.
 */
export function groupFavHadith<T extends FavGroupItem>(
  items: readonly T[],
  chapterOf: (item: T) => number | null | undefined,
): FavBookGroup<T>[] {
  const byBook = new Map<BookId, Map<number | null, T[]>>();
  for (const item of items) {
    const ch = chapterOf(item);
    if (ch === undefined) continue;
    const chapters = byBook.get(item.book) ?? new Map<number | null, T[]>();
    byBook.set(item.book, chapters);
    const list = chapters.get(ch) ?? [];
    chapters.set(ch, list);
    list.push(item);
  }
  return [...byBook.entries()]
    .sort(([a], [b]) => BOOKS.indexOf(a) - BOOKS.indexOf(b))
    .map(([book, chapters]) => {
      const groups = [...chapters.entries()]
        .sort(([a], [b]) => (a ?? -1) - (b ?? -1))
        .map(([ch, list]) => ({ ch, items: [...list].sort((x, y) => x.n - y.n) }));
      return { book, count: groups.reduce((s, g) => s + g.items.length, 0), chapters: groups };
    });
}
