/**
 * A page read a few lines at a time.
 *
 * The reader's rule is that a page on screen long enough has been read, and for
 * a target of two or three pages a day that is exactly right. It is wrong for
 * the person who set **three lines a day**: they will be on the same page all
 * week, and logging the whole of it the first evening marks read what they have
 * not reached and moves their place past it. Reported on device — *"i have
 * selected 0.2 ... but still its logging page complete"*.
 *
 * So while the target is under a page, a sitting earns **the day's share** of
 * the page rather than the page. Five days at 0.2 finish it; on the fifth the
 * page is logged exactly as any other page is, the bookmark moves, and the
 * record is the same shape as everyone else's.
 *
 * Two things this file does not decide, both in `recordDwell`:
 *
 *  - **A day buys one share for the category**, not one per page. Three lines a
 *    day is three lines, whatever you turn past on the way.
 *  - **Turning over is finishing.** Sitting with the page *after* one that is
 *    part-read logs the earlier one whole, so a small target never means that
 *    someone who read ten pages in a sitting has nine of them recorded a week
 *    late.
 *
 * Pure, and out of the database so jest can exercise it: the rule is arithmetic
 * and a calendar day, and neither needs SQLite.
 */

import { type DayStr } from './dates';
import { LINES_PER_PAGE, roundTarget } from './target';

/** A page part-read: how much of it is earned, and when it last earned. */
export type Credit = { earned: number; day: DayStr | null };

/**
 * Whether this target makes a page more than one day's work.
 *
 * Zero is "no target named", not "a very small target" — someone who has never
 * set one gets the ordinary rule, a page at a time. A whole page or more is the
 * ordinary rule too: the smallest thing that target asks for is a page, which
 * is the smallest thing the app records.
 */
export function earnsByLine(target: number): boolean {
  return target > 0 && target < 1;
}

export type Earning = {
  /** The credit after this sitting, in pages. Never over a whole one. */
  earned: number;
  /** What this sitting added. Zero when today's share was already earned. */
  added: number;
  /** The page is now whole: the caller records it and drops the credit. */
  complete: boolean;
};

/**
 * One sitting's share of a page.
 *
 * **A day buys one share, however long you sit.** The target is a rate per day,
 * so coming back to the same page after 'asr does not earn a second helping of
 * it — otherwise a page could be finished in an afternoon of putting the phone
 * down and picking it up, which is the thing the per-page dwell already exists
 * to prevent.
 *
 * Held to two decimals of a page, like the target itself: see `roundTarget`.
 * The cap at one page means the last share is however much was left, so no page
 * is ever more than whole and the arithmetic cannot drift past it.
 */
export function earnShare(credit: Credit | null, target: number, today: DayStr): Earning {
  const earned = credit?.earned ?? 0;
  if (credit?.day === today) return { earned, added: 0, complete: false };

  const next = roundTarget(Math.min(1, earned + target));
  return { earned: next, added: roundTarget(next - earned), complete: next >= 1 };
}

/**
 * A credit in lines, for saying it back.
 *
 * Rounded, because lines are how the target was set and the only unit finer
 * than a page anyone reads in — and never down to nothing: a target of a
 * hundredth of a page is a real sitting's work, and "0 of 15 lines" after a
 * sitting reads as the app having failed rather than as a very small share.
 */
export function linesOf(earned: number): number {
  if (earned <= 0) return 0;
  return Math.max(1, Math.round(earned * LINES_PER_PAGE));
}

/**
 * An amount of reading as whole pages and the lines over — 15.5 is fifteen
 * pages and five lines, the way it is said aloud and the way Tracking shows it.
 *
 * Lines are the finest unit the app reads in, so anything under one line
 * rounds to nothing except a real, tiny credit, which `linesOf` keeps at one.
 */
export function pagesAndLines(amount: number): { pages: number; lines: number } {
  if (!(amount > 0)) return { pages: 0, lines: 0 };
  const whole = Math.floor(amount + 1e-9);
  const lines = linesOf(amount - whole);
  return lines >= LINES_PER_PAGE ? { pages: whole + 1, lines: 0 } : { pages: whole, lines };
}

/**
 * What reciting `lines` of a page is worth, in pages.
 *
 * The other rule on this page is a *rate*: a target of three lines a day earns
 * three lines because that is what the day is worth, not because anybody
 * counted what was read. Self-tasmee' is the one place in the app where the
 * lines are actually known — the cover comes down one line at a time and the
 * app moved it — so a recitation stopped half way through is measured rather
 * than assumed. Reported on device: *"when i am revealing the ayah than system
 * know on which line i am in ... so it will logged accroding to that"*.
 *
 * **Never a whole page.** Fifteen lines out of fifteen is a page recited
 * through, and that is the done sheet's business: it asks how it went and
 * `recordTasmee` logs the page with the verdict. A credit row standing at a
 * whole page would be a page read that nothing ever logs, so the last line is
 * withheld here and the cap is fourteen fifteenths.
 */
export function measuredShare(lines: number): number {
  const seen = Math.max(0, Math.min(LINES_PER_PAGE - 1, Math.floor(lines)));
  return roundTarget(seen / LINES_PER_PAGE);
}
