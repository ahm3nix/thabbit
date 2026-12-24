import type { DayStr } from './dates';
import { bookTotal, chaptersOf, isDbBook, type BookId, type DbBookId } from './hadith';
import { targetKeeping, type TargetKeeping } from './pace';

/**
 * Hadith tracking — asked for on 2026-10-21, "hadith should be tracked like the
 * Qur'an". The rules, kept pure so jest holds them; `src/db/hadithTrack.ts`
 * does the reading and writing.
 *
 * A category covers one or more spans, each a stretch of one book given as
 * positions in it (`ord`, 1-based), never the printed numbers, which have gaps
 * and "402.2"s. Span order is reading order: a category of Muslim then Bukhari
 * finishes Muslim first.
 *
 * His answers, which these follow:
 * - **Any reading in its books counts**, for every category whose spans hold
 *   the hadith, wherever it was opened from.
 * - **Counted by dwell**: a hadith open long enough to have been read.
 * - **A daily target, nothing else** — no rounds. A hadith is one step of
 *   progress however often it is read, but each day it is read counts towards
 *   that day (2026-11-03: "if i open hadith again it didnt count on daily
 *   reading"), and twice in one day counts once.
 */

export type HadithSpanLike = { book: string; fromOrd: number; toOrd: number };
export type Place = { book: string; ord: number };

export const placeKey = (p: Place): string => `${p.book}:${p.ord}`;

/** A whole book, first hadith to last. an-Nawawi's 42 are numbered as they are ordered. */
export function wholeBook(book: BookId): HadithSpanLike {
  return { book, fromOrd: 1, toOrd: bookTotal(book) };
}

/**
 * The positions chapters `fromCh` to `toCh` hold, in the order the book lists
 * them. A pair given backwards is read forwards; a chapter the book lacks gives
 * null, so a stale editor cannot save a span of nothing.
 */
export function spanForChapters(book: DbBookId, fromCh: number, toCh: number): HadithSpanLike | null {
  const list = chaptersOf(book);
  let a = list.findIndex((c) => c.ch === fromCh);
  let b = list.findIndex((c) => c.ch === toCh);
  if (a < 0 || b < 0) return null;
  if (a > b) [a, b] = [b, a];
  const last = list[b];
  return { book, fromOrd: list[a].start, toOrd: last.start + last.total - 1 };
}

export function inSpan(s: HadithSpanLike, p: Place): boolean {
  return s.book === p.book && p.ord >= s.fromOrd && p.ord <= s.toOrd;
}

/** Every category one of whose spans holds the hadith. */
export function categoriesCovering(spans: readonly (HadithSpanLike & { categoryId: number })[], p: Place): number[] {
  const ids = new Set<number>();
  for (const s of spans) if (inSpan(s, p)) ids.add(s.categoryId);
  return [...ids];
}

/**
 * A category's hadith in reading order, each once. Spans that overlap — the
 * editor allows it — do not count a hadith twice. Bukhari whole is 7,589
 * entries, which is nothing to walk.
 */
export function sequence(spans: readonly HadithSpanLike[]): Place[] {
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const s of spans) {
    for (let ord = s.fromOrd; ord <= s.toOrd; ord++) {
      const p = { book: s.book, ord };
      const k = placeKey(p);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(p);
    }
  }
  return out;
}

/** How many hadith the spans hold, and how many of those are read. */
export function progress(spans: readonly HadithSpanLike[], read: ReadonlySet<string>): { done: number; total: number } {
  const seq = sequence(spans);
  return { done: seq.filter((p) => read.has(placeKey(p))).length, total: seq.length };
}

/**
 * Where Continue opens: the first unread hadith at or after the bookmark, then
 * the earliest one skipped, then null — finished. Forwards first, as the
 * Qur'an's resume is (2026-10-09): someone reading on is not sent back to a
 * hadith they passed over on purpose until there is nothing ahead.
 */
export function resumePoint(spans: readonly HadithSpanLike[], read: ReadonlySet<string>, bookmark: Place | null): Place | null {
  const seq = sequence(spans);
  const at = bookmark ? seq.findIndex((p) => p.book === bookmark.book && p.ord === bookmark.ord) : -1;
  for (let i = Math.max(0, at); i < seq.length; i++) if (!read.has(placeKey(seq[i]))) return seq[i];
  for (let i = 0; i < Math.max(0, at); i++) if (!read.has(placeKey(seq[i]))) return seq[i];
  return null;
}

/**
 * Whether reading `landed` moves the bookmark: forwards in reading order, or
 * onto a hadith never read before (`newGround`), wherever it lies. Looking back
 * at one already read leaves the place alone (`readEffect` keeps it away from here). A bookmark
 * outside the spans (they were edited) is replaced by any place inside.
 *
 * New ground moves it because forwards-only let one stray read far ahead pin
 * Continue there for good — reading on from where you really were was always
 * "behind" it (2026-10-28, the Qur'an's 41 → 572 → 42; see `advancesBookmark`).
 */
export function advances(spans: readonly HadithSpanLike[], bookmark: Place | null, landed: Place, newGround = false): boolean {
  const seq = sequence(spans);
  const to = seq.findIndex((p) => p.book === landed.book && p.ord === landed.ord);
  if (to < 0) return false;
  if (!bookmark) return true;
  const from = seq.findIndex((p) => p.book === bookmark.book && p.ord === bookmark.ord);
  return from < 0 || to > from || (newGround && to !== from);
}

/**
 * What opening a hadith now does for one category, given the days it was read.
 * Only a `first` reading can move the bookmark: going back over one already read
 * is revision, and `advances` would carry the place forward to wherever it lies.
 */
export type ReadEffect = 'first' | 'again' | 'already-today';
export function readEffect(dates: readonly DayStr[], day: DayStr): ReadEffect {
  if (dates.includes(day)) return 'already-today';
  return dates.length ? 'again' : 'first';
}

/** The latest day each hadith was read on. Rows repeat now, and come in no set order. */
export function lastReadDates(rows: readonly (Place & { date: DayStr })[]): Map<string, DayStr> {
  const out = new Map<string, DayStr>();
  for (const r of rows) {
    const key = placeKey(r);
    const seen = out.get(key);
    if (!seen || r.date > seen) out.set(key, r.date);
  }
  return out;
}

/**
 * How long a hadith must stay open to count: 4 seconds for the shortest, 15 at
 * most, in between by length. Measured on the Arabic, which is always shown —
 * a long chain of narrators is still a long read. Roughly 50 letters a second,
 * a quick reading pace, so a reader is never made to wait to be counted.
 */
export const DWELL_MIN_MS = 4000;
export const DWELL_MAX_MS = 15000;
export function dwellMs(textLength: number): number {
  const ms = Math.round((Math.max(0, textLength) / 50) * 1000);
  return Math.min(DWELL_MAX_MS, Math.max(DWELL_MIN_MS, ms));
}

/**
 * The daily target, kept the way a Qur'an category's is: each read hadith is a
 * day's "page", and `remaining` caps what can be owed, so nobody is behind on
 * hadith that were never in front of them.
 */
export function hadithKeeping({
  dates,
  today,
  target,
  from,
  remaining,
}: {
  dates: readonly DayStr[];
  today: DayStr;
  target: number;
  from: DayStr | null;
  remaining: number;
}): TargetKeeping | null {
  return targetKeeping({ firstDates: dates, today, target, from, remaining });
}

/** One row of a category's board: a chapter's hadith (or an-Nawawi's run), as positions. */
export type BoardRow = { book: string; ch: number | null; fromOrd: number; toOrd: number };

/**
 * A category's board, the hadith counterpart of the Qur'an's juz strips —
 * asked for on 2026-10-28, "just like Quran there is no board for Hadith
 * tracking". One row per chapter a span touches, clipped to the span, in
 * reading order; an-Nawawi, which has no chapters, is one row. A book that
 * appears in two spans is drawn once, as `sequence` counts it once.
 */
export function boardRows(spans: readonly HadithSpanLike[]): BoardRow[] {
  const rows: BoardRow[] = [];
  const seen = new Set<string>();
  for (const s of spans) {
    if (s.book === 'nawawi' || !isDbBook(s.book)) {
      rows.push({ book: s.book, ch: null, fromOrd: s.fromOrd, toOrd: s.toOrd });
      continue;
    }
    for (const c of chaptersOf(s.book)) {
      const from = Math.max(s.fromOrd, c.start);
      const to = Math.min(s.toOrd, c.start + c.total - 1);
      if (from > to) continue;
      const k = `${s.book}:${c.ch}:${from}`;
      if (seen.has(k)) continue;
      seen.add(k);
      rows.push({ book: s.book, ch: c.ch, fromOrd: from, toOrd: to });
    }
  }
  return rows;
}

/** A board row's identity — also the FlatList key. */
export const rowKey = (r: BoardRow): string => `${r.book}:${r.ch ?? 0}:${r.fromOrd}`;

/** What the board draws, top to bottom: each book's heading, then its rows. */
export type BoardItem =
  | { kind: 'book'; book: string; done: number; total: number; open: boolean }
  | { kind: 'row'; row: BoardRow; done: number; open: boolean };

/**
 * The board with its folds applied (2026-10-28: "sahih bukhari have 97 books
 * add expand collapse … in scrolling it will take longer to find end").
 *
 * Every book keeps its heading, with the book's count, and a closed book shows
 * nothing under it. A chapter row is one line until opened. A row with no
 * chapter — an-Nawawi's run — has nothing to fold into and is always open.
 */
export function boardItems(
  rows: readonly BoardRow[],
  read: { has(key: string): boolean },
  closedBooks: ReadonlySet<string>,
  openRows: ReadonlySet<string>,
): BoardItem[] {
  const out: BoardItem[] = [];
  let head: Extract<BoardItem, { kind: 'book' }> | null = null;
  for (const row of rows) {
    if (!head || head.book !== row.book) {
      head = { kind: 'book', book: row.book, done: 0, total: 0, open: !closedBooks.has(row.book) };
      out.push(head);
    }
    let done = 0;
    for (let o = row.fromOrd; o <= row.toOrd; o++) if (read.has(`${row.book}:${o}`)) done++;
    head.done += done;
    head.total += row.toOrd - row.fromOrd + 1;
    if (head.open) out.push({ kind: 'row', row, done, open: row.ch === null || openRows.has(rowKey(row)) });
  }
  return out;
}

/** The row a place falls in — the one the board opens first, so Continue is in sight. */
export function rowOf(rows: readonly BoardRow[], place: Place | null): BoardRow | null {
  if (!place) return null;
  return rows.find((r) => r.book === place.book && place.ord >= r.fromOrd && place.ord <= r.toOrd) ?? null;
}
