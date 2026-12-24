/**
 * WCAG contrast arithmetic, and the one decision that follows from it: which
 * ink to put on a fill you do not control.
 *
 * Pure and dependency-free, so both `kit.tsx` and `strengthRamp.test.ts` can use
 * the same numbers rather than each keeping a private copy — which is how the
 * test came to be measuring one thing while the app drew another.
 */

/** `#RRGGBB` → the three channels as 0..1. Tolerates a missing `#`. */
function channels(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** sRGB relative luminance, the quantity every contrast ratio is built from. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 (identical) to 21 (black on white). Order-free. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Which of two inks to write on `fill` — whichever can actually be read.
 *
 * **Why this exists.** A selected chip is painted in its category's own colour
 * and its label was always the theme's `onLeaf`, i.e. white in daylight. That is
 * fine on the deep blues and plums and badly wrong on the bright ones: white on
 * the amber swatch is 2.75:1, well under the 4.5:1 a label needs, and the same
 * for eight of the twelve. The category palette cannot be re-picked to fix it —
 * a category's colour is stored per row, so old rows keep whatever they were
 * made with — so the ink has to adapt to the fill instead of the other way
 * round.
 *
 * Ties go to the dark ink: at equal contrast a dark label on a saturated fill
 * holds up better in sunlight than a white one.
 */
export function readableInkOn(fill: string, dark: string, light: string): string {
  return contrastRatio(dark, fill) >= contrastRatio(light, fill) ? dark : light;
}
