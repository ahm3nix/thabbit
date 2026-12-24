import { pageRange, TOTAL_PAGES } from './mushaf';
import { endOfPage } from './reading';

/**
 * Bookmark arithmetic, kept out of `src/db/bookmark.ts` so jest can exercise it
 * without pulling in expo-sqlite (which has no Node build).
 */

/**
 * The pages a bookmark move covers.
 *
 * From nothing to page P, only P is recorded — the user might have joined the
 * app halfway through the mushaf, and crediting them with pages 1..P they never
 * opened would be a lie the tracking grid then repeats.
 *
 * Otherwise every page from the old bookmark to the new one is covered,
 * inclusive at both ends. Inclusive of the old page because a bookmark marks
 * where you *stopped*, mid-page, so you finished that page this session too.
 * Backwards moves are handled by `pageRange`, which tolerates its ends being
 * given in either order.
 */
export function pagesCovered(previousPage: number | null, nextPage: number): number[] {
  if (!Number.isInteger(nextPage) || nextPage < 1 || nextPage > TOTAL_PAGES) return [];
  if (previousPage === null) return [nextPage];
  return pageRange(previousPage, nextPage);
}

/** The part of a category that says where you got to. */
export type BookmarkState = {
  bookmarkPage: number | null;
  bookmarkSurah: number | null;
  bookmarkAyah: number | null;
  lastReadAt: string | null;
};

/**
 * Whether a page that just recorded itself should become the category's place.
 *
 * **Auto-sync moves a bookmark forwards only.** It used to write whichever page
 * the dwell last landed on, which meant merely *opening* a category and sitting
 * on the page in front of you re-stamped where you had got to — and since a
 * category with nothing read yet opens at the start of its range, tapping
 * through several of them on Today left every card claiming the same place,
 * none of them where the user had actually left off. The wall was right the
 * whole time, because the pages themselves were logged correctly; it was only
 * the "you got to here" line that had been overwritten.
 *
 * Going back over an earlier page is still recorded, still counted, and still
 * updates when you last read — it just does not undo how far you have come. The
 * one thing that may move a bookmark backwards is the user saying so in the log
 * sheet, which is a sentence they typed rather than a page they sat on.
 *
 * **Or a page not yet read this round** (`newGround`). Revision is a page read
 * again; a page this round has never logged is new reading wherever it lies, and
 * where new reading happened is where you are. Without this a single stray page
 * far ahead pinned the bookmark for good: 2026-10-28, "i ended reciting to 41
 * than i just accidentally logged or read 572 than i removed it ... even that i
 * read page 42 it still take start from 572" — removing one box left its spread
 * partner (or another stray) standing, and 42 was "behind" it, so nothing he read
 * could bring Continue back.
 */
export function advancesBookmark(current: number | null, landed: number, newGround = false): boolean {
  return current === null || landed > current || (newGround && landed !== current);
}

/**
 * Whether lines just revealed on a page should become the category's place.
 *
 * **A reveal is reading, so it says where you got to.** It used to write only a
 * credit, and a page part-recited is not a logged page — so the bookmark stayed
 * where it was and the reader reopened at the start of the range. Reported on
 * device: *"i have started from Al shura & logged 2 lines by revealing so when i
 * open again it continues from Al Imran"*. The ayah the cover stopped in is
 * written with the page, and an ayah that is not the page's last one is exactly
 * what `resumePoint` reads as "stopped inside this page".
 *
 * The same rule as `advancesBookmark` — forwards, or onto a page not yet read
 * this round — with one addition: on the bookmark's own page the ayah may move
 * on, never back. A page outside every span is not this category's reading and
 * moves nothing.
 */
export function revealAdvancesBookmark(
  current: Pick<BookmarkState, 'bookmarkPage' | 'bookmarkSurah' | 'bookmarkAyah'>,
  page: number,
  reached: { surah: number; ayah: number },
  spans: readonly PageRange[],
  newGround = false,
): boolean {
  if (!inSpans(spans, page)) return false;
  if (advancesBookmark(current.bookmarkPage, page, newGround)) return true;
  if (current.bookmarkPage !== page) return false;
  if (current.bookmarkSurah === null || current.bookmarkAyah === null) return true;
  return reached.surah * 1000 + reached.ayah > current.bookmarkSurah * 1000 + current.bookmarkAyah;
}

/** What a category looks like before anything has been read under it. */
export const NO_BOOKMARK: BookmarkState = {
  bookmarkPage: null,
  bookmarkSurah: null,
  bookmarkAyah: null,
  lastReadAt: null,
};

/**
 * Whether the stored ayah is this app's guess rather than the user's answer.
 *
 * This is the rule that decides what an edit is allowed to touch. `endOfPage` is
 * deterministic, so an ayah equal to it was written by auto-sync and carries no
 * intent — safe to recompute. An ayah that differs was typed in the log sheet,
 * and correcting a page number is not permission to throw it away. Someone who
 * happens to type the page's own last ayah is indistinguishable from the guess,
 * and it does not matter: the value that would be written is the value already
 * there.
 *
 * Anything that cannot be proved to be the guess is treated as the user's.
 */
export function isAutoBookmark(
  s: Pick<BookmarkState, 'bookmarkPage' | 'bookmarkSurah' | 'bookmarkAyah'>,
): boolean {
  // No ayah stored at all: nothing of the user's to protect.
  if (s.bookmarkSurah === null && s.bookmarkAyah === null) return true;
  // An ayah with no page to check it against. Unreachable through the app, but
  // reachable through a restored backup, so it is protected rather than trusted.
  if (s.bookmarkPage === null) return false;
  const end = endOfPage(s.bookmarkPage);
  return !!end && end.surah === s.bookmarkSurah && end.ayah === s.bookmarkAyah;
}

/**
 * Where the bookmark falls back to when the entry it stood on is deleted.
 *
 * `survivor` is the newest entry left under that category, or null when the
 * delete emptied it — in which case the category goes back to looking untouched,
 * because that is what it is.
 *
 * `reviews` stores no surah or ayah, so a hand-typed one cannot be recovered
 * from the rows; the honest answer there is to leave the whole bookmark standing
 * and say so, which is what returning `current` unchanged means.
 */
export function rolledBackBookmark(
  current: BookmarkState,
  survivor: { page: number; at: string } | null,
): BookmarkState {
  if (!isAutoBookmark(current)) return current;
  if (!survivor) return NO_BOOKMARK;
  const end = endOfPage(survivor.page);
  return {
    bookmarkPage: survivor.page,
    bookmarkSurah: end?.surah ?? null,
    bookmarkAyah: end?.ayah ?? null,
    lastReadAt: survivor.at,
  };
}

/**
 * Where the bookmark goes when the entry it stood on is moved to another page.
 *
 * Only when the bookmark is actually on the page being moved, and only when its
 * ayah is the guess — see `isAutoBookmark`. `lastReadAt` is untouched: the entry
 * was mis-numbered, not mis-timed.
 */
export function movedBookmark(current: BookmarkState, from: number, to: number): BookmarkState {
  if (current.bookmarkPage !== from) return current;
  if (!isAutoBookmark(current)) return current;
  const end = endOfPage(to);
  return {
    ...current,
    bookmarkPage: to,
    bookmarkSurah: end?.surah ?? null,
    bookmarkAyah: end?.ayah ?? null,
  };
}

export type PageRange = { from: number; to: number };

/**
 * A range the user typed, pulled onto the mushaf and put the right way round. A
 * category is always working *somewhere*, so an unusable range falls back to the
 * whole mushaf rather than to nothing.
 */
export function normalizeRange(from: number, to: number): PageRange {
  const lo = Number.isFinite(from) ? Math.round(from) : 1;
  const hi = Number.isFinite(to) ? Math.round(to) : TOTAL_PAGES;
  return {
    from: Math.min(TOTAL_PAGES, Math.max(1, Math.min(lo, hi))),
    to: Math.min(TOTAL_PAGES, Math.max(1, Math.max(lo, hi))),
  };
}

/** How many pages a range spans, both ends included. */
export function rangeSize(range: PageRange): number {
  return range.to - range.from + 1;
}

/**
 * Overlapping and touching spans folded into the fewest that cover the same
 * pages, in page order.
 *
 * A category holds as many ranges as its owner needs, and nothing stops two of
 * them crossing — "Al-Baqarah" and "the first juz" are both real things to name,
 * and they share pages 2 to 21. Every count over a set of ranges therefore has
 * to go through this: the sum of the sizes would say 70 pages where the mushaf
 * holds 49, and a progress bar built on it could never reach the end.
 *
 * Touching counts as overlapping — 1–10 and 11–20 come back as 1–20 — because
 * they cover a contiguous stretch and the merged form is the shorter true
 * statement of it. Nothing here reorders the user's ranges as they are *shown*;
 * this is only for arithmetic.
 */
export function mergeSpans(spans: readonly PageRange[]): PageRange[] {
  const sorted = [...spans].sort((a, b) => a.from - b.from || a.to - b.to);
  const merged: PageRange[] = [];
  for (const span of sorted) {
    const last = merged[merged.length - 1];
    if (last && span.from <= last.to + 1) {
      if (span.to > last.to) last.to = span.to;
      continue;
    }
    merged.push({ from: span.from, to: span.to });
  }
  return merged;
}

/**
 * Pages as the shortest list a person reads: "22–41, 45, 50–51".
 *
 * For the Clear screen, which listed the pages it was about to delete only up
 * to twenty-four of them and otherwise named juz — "I can't see what page
 * numbers I am clearing", 2026-10-16. Any selection fits in a line or two
 * this way.
 */
export function formatSpans(pages: readonly number[]): string {
  return mergeSpans(pages.map((p) => ({ from: p, to: p })))
    .map((s) => (s.from === s.to ? `${s.from}` : `${s.from}–${s.to}`))
    .join(', ');
}

/** How many distinct pages a set of spans covers. */
export function spansSize(spans: readonly PageRange[]): number {
  return mergeSpans(spans).reduce((n, s) => n + rangeSize(s), 0);
}

/**
 * Every page the spans cover, once each, in order.
 *
 * Merged first, so two overlapping ranges — which the category editor allows on
 * purpose — yield each shared page a single time. `spansSize` is the same
 * arithmetic without building the list; this exists for callers that have to
 * *visit* every page rather than count them, such as tallying the mushaf wall
 * by strength band.
 */
export function pagesOfSpans(spans: readonly PageRange[]): number[] {
  const out: number[] = [];
  for (const span of mergeSpans(spans)) {
    for (let p = span.from; p <= span.to; p++) out.push(p);
  }
  return out;
}

/** Whether a page falls inside any of them. */
export function inSpans(spans: readonly PageRange[], page: number): boolean {
  return spans.some((s) => page >= s.from && page <= s.to);
}

/**
 * Where "carry on reading" opens, given where a category got to.
 *
 * **The page after the one that was finished, not that page again.** A bookmark
 * records the last page *read*, and opening there put the user back on a page
 * they had already been through — every session started with a swipe past it.
 * So the card still says where reading stopped, and the reader opens where it
 * has not been.
 *
 * Two things hold it back:
 *
 *  - **A hand-typed ayah.** See `isAutoBookmark`: an ayah that is not the page's
 *    own last one is the user saying they stopped mid-page, so that page is
 *    unfinished and resuming lands on it.
 *  - **The end of what the category tracks.** Advancing follows the ranges
 *    rather than the mushaf — from the last page of one stretch it jumps to the
 *    first page of the next, and from the last page of the last stretch it stays
 *    put, because there is nothing further to read under this category. That is
 *    the state Today already answers with its next-round offer.
 *
 * A bookmark outside every range is someone who read past what they tracked;
 * that simply advances by one. Null in, null out — nothing has been read here,
 * so where the category *starts* is the caller's question, not this one's.
 */
export function resumePageOf(
  bookmark: Pick<BookmarkState, 'bookmarkPage' | 'bookmarkSurah' | 'bookmarkAyah'>,
  spans: readonly PageRange[],
): number | null {
  const page = bookmark.bookmarkPage;
  if (page === null) return null;
  if (!isAutoBookmark(bookmark)) return page;
  const next = page + 1;
  if (next > TOTAL_PAGES) return page;
  if (!inSpans(spans, page) || inSpans(spans, next)) return next;
  const later = mergeSpans(spans).find((s) => s.from > page);
  return later ? later.from : page;
}

/**
 * Where a category's reading actually stands, and why the reader opens there.
 *
 * `resumePageOf` above answers from the bookmark alone, which is all the reader
 * used to know. It is right about one thing and blind to another: right that the
 * page after the last one finished is where to carry on, blind to any page of
 * the range that was *never* covered. Read pages 1-5, jump to 20, read on, and
 * the bookmark says 25 while six to nineteen have never been opened — and the
 * old answer walked you further away from them every session.
 *
 * So this asks the pages themselves. `covered` is what the category has logged
 * **this round**; the first page of the range that is not in it is the honest
 * place to carry on from, and the reason says which of four situations that is:
 *
 *  - `start` — nothing logged this round, so the range's own first page.
 *  - `continue` — straight on from where reading stopped.
 *  - `gap` — an unread page *behind* the bookmark, once nothing is left
 *    ahead of it. The reader says so rather than moving the user silently
 *    backwards. While pages remain ahead, a gap is never where resuming goes.
 *  - `finished` — every page of the range is covered, and the page given is
 *    where they stopped. Nothing left to open at; what is wanted here is the
 *    offer of another round.
 *
 * **While pages remain ahead, nothing before is offered.** Someone who joins a
 * whole-mushaf category at page 300 is not sent to page 1. But once the end is
 * reached, the pages before where they began are what the round still needs: the
 * search used to stop at the earliest page covered, so starting juz 25 in the
 * middle and reading to its end called it finished with its first pages unread
 * (his report, 2026-12-22).
 */
export type ResumeReason = 'start' | 'continue' | 'gap' | 'finished';

export type ResumePoint = { page: number; reason: ResumeReason };

export function resumePoint(
  bookmark: Pick<BookmarkState, 'bookmarkPage' | 'bookmarkSurah' | 'bookmarkAyah'>,
  spans: readonly PageRange[],
  covered: ReadonlySet<number>,
): ResumePoint {
  const merged = mergeSpans(spans);
  const start = merged[0]?.from ?? 1;
  const page = bookmark.bookmarkPage;

  // A hand-typed ayah outranks the pages: the user has said they stopped inside
  // this one, so it is unfinished however the log reads.
  if (page !== null && !isAutoBookmark(bookmark)) return { page, reason: 'continue' };

  const inside = [...covered].filter((p) => inSpans(merged, p));
  if (!inside.length) {
    // Nothing of the range logged this round — a fresh round, or a category
    // whose reading has all been outside what it tracks. The bookmark is the
    // only evidence there is. A place inside the range with nothing logged was
    // left by revealed lines, so that page is still being read — even when the
    // ayah reached is the page's last, which looks like a finished page.
    if (page !== null && inSpans(merged, page)) return { page, reason: 'continue' };
    const resume = resumePageOf(bookmark, merged);
    return resume === null ? { page: start, reason: 'start' } : { page: resume, reason: 'continue' };
  }

  // Onwards from where reading stopped first. Pages skipped behind it are
  // offered on Tracking ("Go to page 428"), not forced: sending every resume back
  // to the oldest gap is what he hit on 2026-10-09 — revealed to page 453, logged
  // the page, and Continue took him back to 428.
  const ahead = page === null ? null : firstUnread(merged, covered, page);
  if (ahead !== null) return { page: ahead, reason: 'continue' };
  const unread = firstUnread(merged, covered, start);
  if (unread === null) return { page: page ?? merged[merged.length - 1].to, reason: 'finished' };
  if (page === null) return { page: unread, reason: 'start' };
  // Nothing left ahead: the gaps are all that is left of the range.
  return { page: unread, reason: unread < page ? 'gap' : 'continue' };
}

/** The first page at or after `from` that the spans hold and `covered` does not. */
export function firstUnread(
  spans: readonly PageRange[],
  covered: ReadonlySet<number>,
  from = 1,
): number | null {
  for (const span of mergeSpans(spans)) {
    for (let page = Math.max(span.from, from); page <= span.to; page++) {
      if (!covered.has(page)) return page;
    }
  }
  return null;
}

/**
 * Where the pages that are still to go actually are.
 *
 * **"21 to go" is not a number anyone can check, and that is how it goes
 * wrong.** Reported on device: the card said twenty-one to go while the
 * bookmark sat six pages from the end of the range, so the app looked as though
 * it could not subtract. It could — fifteen of those pages were behind the
 * bookmark, skipped in passing weeks earlier and never opened. The count was
 * right and the screen gave the reader no way to find that out.
 *
 * So the same number is stated in its two halves. `ahead` is what is left in
 * front of where reading stopped, which is the figure the user is holding;
 * `skipped` is the rest, and the screen offers to go there.
 *
 * `at` is the bookmark — the last page finished. Null means nothing has been
 * read here, so nothing can have been skipped.
 */
export type RemainingSplit = {
  /** Uncovered pages of the range after the bookmark. */
  ahead: number;
  /** Uncovered pages of the range at or before it. */
  skipped: number;
  /** The first of the skipped ones, to offer as somewhere to go. */
  firstSkipped: number | null;
};

export function remainingSplit(
  spans: readonly PageRange[],
  covered: ReadonlySet<number>,
  at: number | null,
): RemainingSplit {
  let ahead = 0;
  let skipped = 0;
  let firstSkipped: number | null = null;
  for (const span of mergeSpans(spans)) {
    for (let page = span.from; page <= span.to; page++) {
      if (covered.has(page)) continue;
      if (at !== null && page <= at) {
        skipped++;
        if (firstSkipped === null) firstSkipped = page;
      } else {
        ahead++;
      }
    }
  }
  return { ahead, skipped, firstSkipped };
}

/**
 * The last page of the stretch the given page belongs to, or of the stretch
 * before it — which is what "your range ends here" means for someone who has
 * just turned past the end of one.
 */
export function spanEndBefore(spans: readonly PageRange[], page: number): number | null {
  let end: number | null = null;
  for (const span of mergeSpans(spans)) {
    if (span.from > page) break;
    end = Math.min(span.to, page);
  }
  return end;
}

/** The first page of the next stretch after this one, when there is one. */
export function nextSpanStart(spans: readonly PageRange[], page: number): number | null {
  const later = mergeSpans(spans).find((s) => s.from > page);
  return later ? later.from : null;
}

export type RangeProgress = {
  /** Distinct pages of the range that have been logged. */
  done: number;
  total: number;
  /** 0..1, safe to hand straight to a progress bar. */
  fraction: number;
  /** Pages of the range not yet logged. */
  remaining: number;
};

/**
 * Progress through a tracked range.
 *
 * Counts *distinct covered pages inside the range*, not the bookmark's distance
 * from the start. Those differ whenever the user jumps around or re-reads, and
 * only the count answers "how much of this have I actually been through".
 */
export function rangeProgress(range: PageRange, coveredPages: Iterable<number>): RangeProgress {
  return spansProgress([range], coveredPages);
}

/**
 * Progress through everything a category tracks, however many pieces that is.
 *
 * The same rule as one range, taken over the union: a page counts once whether
 * it was read twice or falls inside two ranges that overlap. `total` is the
 * merged size for the same reason — see `mergeSpans` — so a bar built on this
 * can always reach its end.
 */
export function spansProgress(
  spans: readonly PageRange[],
  coveredPages: Iterable<number>,
): RangeProgress {
  const merged = mergeSpans(spans);
  const total = merged.reduce((n, s) => n + rangeSize(s), 0);
  let done = 0;
  const seen = new Set<number>();
  for (const page of coveredPages) {
    if (seen.has(page) || !inSpans(merged, page)) continue;
    seen.add(page);
    done++;
  }
  return {
    done,
    total,
    fraction: total > 0 ? Math.min(1, done / total) : 0,
    remaining: Math.max(0, total - done),
  };
}
