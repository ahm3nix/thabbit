import { LINE_CUTS_PER_PAGE, lineCutsOf } from '@/mushaf/lines.gen';
import { LINES_PER_PAGE } from './target';

/**
 * Self-tasmee' — reciting a page with it covered, and letting it down a line at
 * a time to see whether you were right.
 *
 * This is the oldest way of testing hifz there is, and it needs nothing the app
 * does not already have: the page images are here, and where the lines fall on
 * them is measured into `src/mushaf/lines.gen.ts`. **There is no microphone and
 * no recognition.** The app cannot hear you and does not pretend to — what it
 * does is hold the page shut, uncover one line when you say so, and count the
 * times you say you were wrong. The judgement is yours; the bookkeeping is its.
 *
 * That division is the whole design. An app that claimed to grade recitation
 * would be wrong often enough to be worse than useless, and being wrong about
 * someone's Qur'an is not an ordinary bug.
 */

/** Pages of the bundled mushaf have fifteen lines. See `LINES_PER_PAGE`. */
export const TASMEE_LINES = LINES_PER_PAGE;

/**
 * An even split, for the two pages that could not be measured.
 *
 * Pages 1 and 2 are the ornamental opening spread and genuinely do not carry
 * fifteen lines of text, so there is nothing to measure. The bounds are the
 * text frame's, taken from the same scans; within them the cover simply steps
 * in fifteenths, which is the honest answer when there is no line to land on.
 */
const FALLBACK_TOP = 0.047;
const FALLBACK_BOTTOM = 0.898;

/**
 * Where the cover's lower edge sits after `revealed` lines, as a fraction of
 * the page's height.
 *
 * 0 revealed puts it at the top of the first line — the running head, the surah
 * band and the frame stay visible, because you have to know which page you are
 * being asked to recite. 15 revealed puts it at the foot of the last line,
 * which is the whole page uncovered.
 */
export function coverTop(page: number, revealed: number): number {
  const n = Math.max(0, Math.min(TASMEE_LINES, Math.round(revealed)));
  const cuts = lineCutsOf(page);
  if (cuts && cuts.length === LINE_CUTS_PER_PAGE) return cuts[n];
  return FALLBACK_TOP + (n / TASMEE_LINES) * (FALLBACK_BOTTOM - FALLBACK_TOP);
}

/**
 * Where page `p`'s cover begins, as a fraction of its height, or null for a
 * page that lies open. `onScreen` is what is in front of the reader.
 *
 * Every page mounted is covered, not only the one being recited: the pages
 * either side used to lie open until a swipe had come to rest, so turning
 * showed the whole of the next page before its cover dropped (his report,
 * 2026-12-27). The one exception is the leaf of an open spread that comes
 * before the recited one: it has had its turn.
 */
export function coverOn(p: number, onScreen: readonly number[], tasmee: TasmeeState | null): number | null {
  if (!tasmee) return null;
  if (p === tasmee.page) return coverTop(p, tasmee.revealed);
  if (p < tasmee.page && onScreen.includes(p) && onScreen.includes(tasmee.page)) return null;
  return coverTop(p, 0);
}

/**
 * The band one line occupies, as fractions of page height — for pointing at the
 * line the user has just been asked about.
 */
export function lineBand(page: number, line: number): { top: number; bottom: number } | null {
  if (line < 1 || line > TASMEE_LINES) return null;
  return { top: coverTop(page, line - 1), bottom: coverTop(page, line) };
}

/**
 * One page's worth of self-tasmee'.
 *
 * `slips` is per line rather than a running total, so taking one back is exact
 * and so the same line can be missed twice. It is a plain array because it is
 * small, fixed and cheap to copy, which keeps every transition below a pure
 * function returning a new state — no mutation, nothing for a stale closure in
 * the reader to hold on to.
 */
export type TasmeeState = {
  page: number;
  /** How many lines are uncovered, 0 to 15. */
  revealed: number;
  /** Slips marked against each line, indexed from 0. */
  slips: number[];
};

/**
 * `from` is the lines already read on this page in an earlier sitting: the
 * recitation picks up there rather than asking for them again, so five lines
 * yesterday and two today is seven. Held under a whole page, as the ledger is.
 */
export function startTasmee(page: number, from = 0): TasmeeState {
  const revealed = Math.max(0, Math.min(TASMEE_LINES - 1, Math.floor(from)));
  return { page, revealed, slips: new Array(TASMEE_LINES).fill(0) };
}

/** Whether the page is fully uncovered — the point at which there is nothing left to test. */
export function isFinished(state: TasmeeState): boolean {
  return state.revealed >= TASMEE_LINES;
}

/** The line about to be revealed, 1-based, or null when the page is done. */
export function nextLine(state: TasmeeState): number | null {
  return isFinished(state) ? null : state.revealed + 1;
}

export function reveal(state: TasmeeState): TasmeeState {
  if (isFinished(state)) return state;
  return { ...state, revealed: state.revealed + 1 };
}

/** Puts the last line back under the cover, for a tap that came too early. */
export function hideLast(state: TasmeeState): TasmeeState {
  if (state.revealed <= 0) return state;
  const slips = [...state.slips];
  // The line going back under takes its slips with it. Leaving them would make
  // "I got that wrong" survive the user deciding they had not seen it yet.
  slips[state.revealed - 1] = 0;
  return { ...state, revealed: state.revealed - 1, slips };
}

/**
 * Marks a slip on the line just revealed.
 *
 * On the line **just revealed**, not on the one about to be: you say you were
 * wrong after seeing what was there, which means the line in question is the
 * last one uncovered. Before anything is uncovered there is nothing to be wrong
 * about, and the call is a no-op rather than an error.
 */
export function markSlip(state: TasmeeState, line: number = state.revealed): TasmeeState {
  // Any line already uncovered: a slip marked on a word names its own line,
  // which need not be the last one let down.
  if (line < 1 || line > state.revealed) return state;
  const slips = [...state.slips];
  slips[line - 1] += 1;
  return { ...state, slips };
}

/** Takes one slip back off a line — the pill's Undo. Never below zero. */
export function unmarkSlip(state: TasmeeState, line: number): TasmeeState {
  if (line < 1 || line > TASMEE_LINES || state.slips[line - 1] <= 0) return state;
  const slips = [...state.slips];
  slips[line - 1] -= 1;
  return { ...state, slips };
}

export function totalSlips(state: TasmeeState): number {
  return state.slips.reduce((a, b) => a + b, 0);
}

/** Which lines went wrong, 1-based, in order — for the summary at the end. */
export function slippedLines(state: TasmeeState): number[] {
  const out: number[] = [];
  state.slips.forEach((n, i) => {
    if (n > 0) out.push(i + 1);
  });
  return out;
}

/**
 * How it went, as a rating the scheduler understands.
 *
 * A judgement, and deliberately a forgiving one. The thresholds are in whole
 * lines rather than percentages because that is how the person sitting there
 * counts: clean through is strong, one or two slips is a page you know and are
 * still tidying, three or more is a page that needs the work.
 *
 * Only offered — `src/db/marks.ts` writes nothing until the user accepts it.
 * An app that cannot hear the recitation has no business recording a verdict on
 * it unasked.
 */
export function suggestedRating(state: TasmeeState): 1 | 2 | 3 {
  const slips = totalSlips(state);
  if (slips === 0) return 3;
  if (slips <= 2) return 2;
  return 1;
}
