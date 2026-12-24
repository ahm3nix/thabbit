import { create } from 'zustand';

/**
 * Ephemeral view state for the reader. Like `wallPrefs`, none of this is data
 * about your revision, so it stays out of SQLite — the one reader value that
 * does persist is the page you left off on, which lives in the settings table.
 */
const DIM_STEPS = [0, 0.2, 0.4] as const;

/**
 * How many pages to show, and who owns the screen rotation. Shown in the reader
 * as **Auto**, **2 pages** and **Locked**.
 *
 * - `auto` (Auto) follows the device: one page held upright, a two-page
 *   spread held sideways, which is what turning the phone is asking for.
 * - `dual` (2 pages) pins the count at two and turns the screen sideways on
 *   entry, since two pages want the width. Rotation then goes back to the phone.
 * - `locked` (Locked) is `dual` with the screen frozen sideways.
 *
 * `dual` and `locked` are deliberately separate. Freezing rotation is a real
 * decision — it makes turning the phone do nothing — so it takes its own tap and
 * is never arrived at by asking for two pages. See `nextPageMode`.
 *
 * There was a fourth, `single`, forcing one page. The user removed it: `auto`
 * already gives one page upright, which is the only place one page is wanted,
 * so the override was a button press that never earned its space.
 */
export type PageMode = 'auto' | 'dual' | 'locked';

type ReaderPrefs = {
  /** Index into DIM_STEPS. The scan is cream, so night reading dims rather than
   *  inverts — inverting would wreck the tajwid colour coding. */
  dimStep: number;
  /** Header and footer hidden, for reading without furniture. */
  chromeHidden: boolean;
  pageMode: PageMode;
  cycleDim: () => void;
  toggleChrome: () => void;
  setChromeHidden: (hidden: boolean) => void;
  /** Needs the orientation: Locked is only reachable while already sideways. */
  cyclePageMode: (landscape: boolean) => void;
};

export const useReaderPrefs = create<ReaderPrefs>((set) => ({
  dimStep: 0,
  chromeHidden: false,
  pageMode: 'auto',
  cycleDim: () => set((s) => ({ dimStep: (s.dimStep + 1) % DIM_STEPS.length })),
  toggleChrome: () => set((s) => ({ chromeHidden: !s.chromeHidden })),
  setChromeHidden: (chromeHidden) => set({ chromeHidden }),
  cyclePageMode: (landscape) => set((s) => ({ pageMode: nextPageMode(s.pageMode, landscape) })),
}));

/**
 * Where the page-mode button goes next. A state machine rather than a ring,
 * because which modes are worth offering depends on the orientation.
 *
 * Every tap must visibly change something, which is what decides the shape:
 *
 * - **Sideways**, `auto` already draws two pages and neither it nor `dual`
 *   touches rotation, so `dual` is pixel-for-pixel identical to `auto` there —
 *   offering it is a tap that does nothing. Skipped, straight to `locked`, the
 *   only mode that differs sideways.
 * - **Upright**, `locked` is wrong (freezing upright strands two pages in a
 *   shape they do not fit) and the user asked that it never arrive unchosen, so
 *   the only useful override is `dual`, pinning the count at two.
 *
 * Sideways the button is therefore Auto ⇄ Locked; upright it is Auto ⇄ 2 pages.
 */
export function nextPageMode(mode: PageMode, landscape: boolean): PageMode {
  if (mode === 'locked') return 'auto';
  if (landscape) return 'locked';
  return mode === 'auto' ? 'dual' : 'auto';
}

export function dimOpacity(step: number): number {
  return DIM_STEPS[step] ?? 0;
}

export const DIM_LEVELS = DIM_STEPS.length;

/** Whether to draw a spread, resolving `auto` against the current orientation. */
export function isDualPage(mode: PageMode, landscape: boolean): boolean {
  if (mode === 'auto') return landscape;
  return true; // both `dual` and `locked` pin the count at two
}
