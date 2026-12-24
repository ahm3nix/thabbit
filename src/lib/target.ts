/**
 * A daily target, in the units a person actually holds one in.
 *
 * The target used to be reachable only through six chips and a half-page
 * stepper, which is fine for "two a day" and useless for everything else: a
 * page and a half, a tenth of a page while a long range is being held down
 * beside everything else in the day, or the amount someone thinks of as *eight
 * lines* because that is the unit their teacher set it in. Reported on device —
 * *"i cannot choose 0.1 like 1.5 … please make thing that i manually add pages
 * lines"*.
 *
 * **Pages stay the stored unit.** A review is a page, every count in the app is
 * in pages, and a second stored unit would be a second thing that can disagree.
 * Lines are a way of *typing* and *reading* the same number, converted here and
 * nowhere else.
 */

/**
 * Lines to a page of the mushaf this app bundles.
 *
 * The Madani 604-page mushaf is fifteen lines throughout, bar the two opening
 * pages. That exception is not worth modelling: this constant converts a *rate*
 * — "eight lines a day" — and a rate is an average over pages the reader has
 * not reached yet, not a claim about any particular page.
 */
export const LINES_PER_PAGE = 15;

export type TargetUnit = 'pages' | 'lines';

/** One line, as a fraction of a page. The finest target that can be named. */
export const LINE = 1 / LINES_PER_PAGE;

/**
 * A target as typed, in pages a day. Null for anything that is not a number.
 *
 * Empty is null rather than zero: the sheet has its own way of saying "no
 * target", and a cleared readout is someone mid-edit, not someone deciding.
 */
export function targetFromInput(text: string, unit: TargetUnit): number | null {
  const n = Number(text);
  if (!text.trim() || !Number.isFinite(n) || n < 0) return null;
  return roundTarget(unit === 'lines' ? n * LINE : n);
}

/**
 * A target at the precision it can be held to.
 *
 * Two decimals of a page — a fifteenth is 0.07 and two of them are distinct, so
 * nothing anyone can type in either unit is lost, while the arithmetic below
 * never carries a float's tail into a stored number. See the same reasoning on
 * `Stepper`'s snapping.
 */
export function roundTarget(pages: number): number {
  return Number(pages.toFixed(2));
}

/** The same rate in lines, rounded. What "0.53 pages a day" means out loud. */
export function targetInLines(pages: number): number {
  return Math.round(pages * LINES_PER_PAGE);
}

/**
 * Whole pages and the lines left over — for reading a fractional target back as
 * a sentence rather than as a decimal.
 *
 * Rounded through lines first, so 1.53 is one page and eight lines rather than
 * one page and 7.95 of them. A value that rounds up to a whole page comes back
 * as that page with no lines, which is what anyone would say.
 */
export function splitTarget(target: number): { pages: number; lines: number } {
  const lines = targetInLines(target);
  return { pages: Math.floor(lines / LINES_PER_PAGE), lines: lines % LINES_PER_PAGE };
}

/** Whether a target needs saying in lines at all. Whole pages never do. */
export function isWholePages(target: number): boolean {
  return Number.isInteger(target);
}
