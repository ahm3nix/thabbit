import { daysBetween, type DayStr } from './dates';
import { isDue, strengthBand, strengthOf, type StrengthBand } from './srs';

/**
 * How well each page is holding, and which ones are slipping.
 *
 * `src/lib/srs.ts` has always known how to answer this — half-life, decay, a
 * five-band ramp — and the app has been writing the answer to `page_state` on
 * every review. Nothing ever read it. This is the reading half: it turns that
 * table into the two things a person actually asks of it, *how is this page*
 * and *what should I go back to*, and it is pure so both can be tested without
 * a mushaf or a database.
 *
 * **Strength is not coverage, and the wall must never blur the two.** A tile is
 * filled because you read the page; a tile is green because you read it
 * recently enough and it went well. The grid on Tracking draws one or the
 * other, chosen by a switch, never a blend — a single colour meaning both would
 * be a colour meaning neither.
 */

/** One page's cached schedule, as the wall and the list need to see it. */
export type PageStrength = {
  page: number;
  /** 1 immediately after a review, decaying toward 0. */
  strength: number;
  band: StrengthBand;
  lastDate: DayStr;
  /** Days since it was last read. Negative is impossible; 0 means today. */
  daysSince: number;
  due: boolean;
  /** Times it has been rated weak. The page's own record of going wrong. */
  lapses: number;
};

/** The columns of `page_state` this file needs, named so tests need no schema. */
export type ScheduleRow = {
  page: number;
  lastDate: DayStr;
  halfLife: number;
  lapses: number;
  dueDate: DayStr;
};

export function pageStrength(row: ScheduleRow, today: DayStr): PageStrength {
  const strength = strengthOf(row.lastDate, row.halfLife, today);
  return {
    page: row.page,
    strength,
    // Never null: a row in `page_state` is a page with history behind it, which
    // is exactly the case `strengthBand` returns null for the absence of.
    band: strengthBand(strength) ?? 4,
    lastDate: row.lastDate,
    daysSince: Math.max(0, daysBetween(row.lastDate, today)),
    due: isDue(row.dueDate, today),
    lapses: row.lapses,
  };
}

/** Every page's strength, keyed by page, for a grid that asks 604 times. */
export function strengthByPage(
  rows: readonly ScheduleRow[],
  today: DayStr,
): Map<number, PageStrength> {
  const map = new Map<number, PageStrength>();
  for (const row of rows) map.set(row.page, pageStrength(row, today));
  return map;
}

/**
 * The pages worth going back to, weakest first.
 *
 * Three rules, and each one is there to stop the list saying something untrue:
 *
 *  - **Only pages that are due.** A page read this morning is at full strength
 *    and belongs on no list of things to revise, however low its half-life is.
 *    Due is the schedule's own word for "it has been long enough"; using raw
 *    strength instead would put every freshly-learnt page at the top forever.
 *  - **Only pages you are actually working through**, when a range is given. A
 *    hafiz revising juz 30 does not need to be told that a page of al-Baqarah
 *    they read once in March has gone quiet. Pass no range and every page with
 *    history is a candidate, which is what "the whole mushaf" means.
 *  - **Weakest first, then longest unseen.** Two pages at the same band are
 *    separated by how long it has been, so the order never depends on which row
 *    the database happened to hand back first.
 */
export function needsRevising({
  rows,
  today,
  inRange,
  limit = 12,
}: {
  rows: readonly ScheduleRow[];
  today: DayStr;
  /** Omit to consider every page that has been read. */
  inRange?: (page: number) => boolean;
  limit?: number;
}): PageStrength[] {
  const out: PageStrength[] = [];
  for (const row of rows) {
    if (inRange && !inRange(row.page)) continue;
    const s = pageStrength(row, today);
    if (!s.due) continue;
    out.push(s);
  }
  out.sort((a, b) => a.strength - b.strength || b.daysSince - a.daysSince || a.page - b.page);
  return out.slice(0, limit);
}

/**
 * How the range as a whole is holding: how many pages sit in each band, plus the
 * pages that have never been read at all.
 *
 * The summary above the wall, so switching to Strength says something before the
 * eye has finished counting tiles.
 */
export type StrengthSummary = {
  /** Pages per band, strongest (0) to weakest (4). */
  bands: [number, number, number, number, number];
  /** In range, with no review behind them. */
  unread: number;
  /** In range, read, and past their due date. */
  due: number;
  total: number;
};

export function summariseStrength({
  pages,
  byPage,
}: {
  /** Every page of the range, in any order. */
  pages: Iterable<number>;
  byPage: ReadonlyMap<number, PageStrength>;
}): StrengthSummary {
  const bands: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let unread = 0;
  let due = 0;
  let total = 0;
  for (const page of pages) {
    total++;
    const s = byPage.get(page);
    if (!s) {
      unread++;
      continue;
    }
    bands[s.band]++;
    if (s.due) due++;
  }
  return { bands, unread, due, total };
}

/**
 * Pages that go wrong most often, most first.
 *
 * Counted over the `slips` table rather than over `page_state.lapses`, because
 * the two answer different questions: a lapse is a whole page rated weak, a
 * mistake is one slip marked as it happened. The second is the finer record and
 * the one the reader's slip button writes, so it is the one the hotspots read.
 *
 * Pages with no slips are absent rather than zero — a list of places you have
 * never stumbled is not a list of anything. `lines` is which lines, sorted and
 * once each, from the slips marked with the page covered.
 */
export type Hotspot = { page: number; mistakes: number; lastDate: DayStr; lines: number[] };

export function hotspots(
  rows: readonly { page: number; mistakes: number; lastDate: DayStr; lines?: string | null }[],
  limit = 10,
): Hotspot[] {
  return rows
    .filter((r) => r.mistakes > 0)
    .sort((a, b) => b.mistakes - a.mistakes || a.page - b.page)
    .slice(0, limit)
    .map((r) => ({ page: r.page, mistakes: r.mistakes, lastDate: r.lastDate, lines: slipLines(r.lines) }));
}

/** `group_concat`'s "7,3,7" as [3, 7]. Nulls never reach it: SQLite skips them. */
export function slipLines(joined: string | null | undefined): number[] {
  if (!joined) return [];
  const lines = joined
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 15);
  return [...new Set(lines)].sort((a, b) => a - b);
}
