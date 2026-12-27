/**
 * Window size classes, so the app fits the screen it is actually on rather than
 * assuming a 360dp phone.
 *
 * The breakpoints are Material's (600dp / 840dp), which line up with real
 * hardware: a phone upright is compact, a big phone sideways or a small tablet is
 * medium, a tablet sideways is expanded. Kept as pure functions so the decisions
 * are unit-testable instead of scattered inline.
 */
export type SizeClass = 'compact' | 'medium' | 'expanded';

export function sizeClassOf(width: number): SizeClass {
  if (width >= 840) return 'expanded';
  if (width >= 600) return 'medium';
  return 'compact';
}

export function isLandscape(width: number, height: number): boolean {
  return width > height;
}

export type ToolbarMetrics = {
  /** Tap target for a toolbar button. 34 is fine on a phone, mean on a tablet. */
  button: number;
  icon: number;
  /** Show a word under each icon once there is room for it. */
  labels: boolean;
  gap: number;
  /** Gutter between the two leaves of a spread. */
  gutter: number;
};

export function toolbarMetrics(size: SizeClass): ToolbarMetrics {
  if (size === 'expanded') return { button: 46, icon: 24, labels: true, gap: 12, gutter: 8 };
  if (size === 'medium') return { button: 40, icon: 21, labels: true, gap: 8, gutter: 4 };
  return { button: 34, icon: 18, labels: false, gap: 4, gutter: 2 };
}

/**
 * Page sized to use the full width, ignoring the height.
 *
 * The only sizing the reader has. There was once a Fit alternative that capped
 * the height so a whole page always showed; the user dropped it, because on a
 * landscape phone it left 45% of the screen as empty margin — two 0.61-ratio
 * leaves side by side make a 1.22 shape against a screen nearer 2.2, and whole
 * pages simply cannot fill that. Filling the width makes the text as large as
 * the screen allows and can make the page taller than the screen, which the
 * caller has to make scrollable.
 *
 * On a narrow screen this *is* the fit: a page there is limited by width
 * already, so nothing was lost upright.
 */
export function fillPageWidth(
  boxW: number,
  aspect: number,
  pages: 1 | 2,
  gutter: number,
): { w: number; h: number } {
  if (boxW <= 0) return { w: 0, h: 0 };
  const w = pages === 2 ? (boxW - gutter) / 2 : boxW;
  return { w: Math.max(0, w), h: Math.max(0, w / aspect) };
}

/**
 * How tall to make one upright page: all the `room` there is, but never less
 * than its own height, nor more than `stretch` times it. The drawn mushaf puts
 * the extra between its lines; a scan cannot stretch and passes 1. Chosen from
 * the browser preview on 2026-12-27: almost a third of the screen was bare.
 */
export function fillScreen(natural: number, room: number, stretch: number): number {
  return Math.max(natural, Math.min(room, natural * stretch));
}

/**
 * Two pages, edge to edge: each leaf is half the width, and as tall as the
 * screen allows. Where the true shape would be taller than the screen — any
 * phone or tablet held sideways — the height is capped and the scan is widened
 * to fill, never scrolled.
 *
 * Asked for on 2026-10-28, in steps: first "in dual page mode the both pages
 * not fitting the screen" (whole pages, centred, left ~45% of a sideways phone
 * as bands), then, after comparing fill, scroll, half-page steps, squash and
 * stretch in `design-preview/sideways-preview.html`: "if mobile screen is small
 * or large tablet or any other mobile the app auto make it edge to edge". So a
 * sideways phone draws each page ~1.8× wider than the mushaf, and a little soft
 * (a 901px scan across ~1,200px); a tablet ~1.3×. Only ever widened: upright,
 * two pages are width-limited already and keep their true shape.
 */
export function fitSpread(
  boxW: number,
  boxH: number,
  aspect: number,
  gutter: number,
): { w: number; h: number } {
  const fill = fillPageWidth(boxW, aspect, 2, gutter);
  if (boxH <= 0 || fill.h <= boxH) return fill;
  return { w: fill.w, h: boxH };
}
