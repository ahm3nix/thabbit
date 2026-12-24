import { hadithMany, useHadithRead } from '@/db/hadithBooks';
import { useSettings } from '@/db/settings';
import { HADITH_FOLDERS_KEY, parseFolderIds, parseFolders } from '@/lib/favourites';
import { hadithFavKey, isDbBook, starredHadith, type DbBookId, type HadithRef } from '@/lib/hadith';
import { groupFavHadith } from '@/lib/hadithFavGroups';
import { inFilter, liveFilter, type FolderFilter } from '@/ui/FolderBar';

/** The favourites filter as a route param, and back. */
export function favParam(filter: FolderFilter): string {
  return String(filter);
}
export function parseFavParam(value: string | undefined): FolderFilter | null {
  if (value === undefined || value === '') return null;
  if (value === 'all' || value === 'none') return value;
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
}

export type FavNeighbours = {
  prev: HadithRef | null;
  next: HadithRef | null;
  /** 1-based place of this hadith in the list, null once it has been unstarred. */
  place: number | null;
  total: number;
};

/**
 * Prev and Next through the starred hadith, when a hadith was opened from
 * Favourites: "if it's 142 then comes 143, not what I made favourite — it
 * could be 1000" (his report, 2026-11-24). The order is the favourites list's
 * own — book, chapter, hadith — under the category chip that was picked there.
 *
 * The open hadith is put into the order even when it is not starred (just
 * unstarred, say), so Next still goes on from where it would have stood.
 * Undefined when not opened from Favourites, or while the chapters are read.
 */
export function useFavHadithNeighbours(filterParam: string | undefined, current: HadithRef): FavNeighbours | undefined {
  const settings = useSettings();
  const parsed = parseFavParam(filterParam);
  const folders = parseFolders(settings.get(HADITH_FOLDERS_KEY));
  const active = parsed === null ? null : liveFilter(parsed, folders);
  const starred =
    active === null
      ? []
      : starredHadith(settings).filter((ref) => inFilter(active, parseFolderIds(settings.get(hadithFavKey(ref)) ?? '')));
  const same = (a: HadithRef) => a.book === current.book && a.n === current.n;
  const isStarred = starred.some(same);
  const items = isStarred ? starred : [...starred, current];
  const dbRefs = items
    .filter((r): r is HadithRef & { book: DbBookId } => isDbBook(r.book))
    .map((r) => ({ book: r.book, num: String(r.n) }));
  const key = active === null ? '' : dbRefs.map((r) => `${r.book}_${r.num}`).join(',');
  const { data } = useHadithRead(() => hadithMany(active === null ? [] : dbRefs), key);
  if (active === null || data === undefined) return undefined;

  const found = new Map(data.map((h) => [`${h.book}_${h.num}`, h.ch]));
  const order = groupFavHadith(items, (r) => (r.book === 'nawawi' ? null : found.get(`${r.book}_${String(r.n)}`)))
    .flatMap((b) => b.chapters.flatMap((c) => c.items));
  const i = order.findIndex(same);
  if (i < 0) return { prev: null, next: null, place: null, total: starred.length };
  const pick = (j: number) => (order[j] ? { book: order[j].book, n: order[j].n } : null);
  return {
    prev: pick(i - 1),
    next: pick(i + 1),
    // When starred, `order` holds only the starred, so its index is the place.
    place: isStarred ? i + 1 : null,
    total: starred.length,
  };
}
