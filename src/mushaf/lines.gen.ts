import { linesOf } from './live/layout';

/**
 * Where the lines fall on each page of the public build's drawn mushaf — the
 * same table `lines.gen.ts` measures off the scans, but exact, because the
 * page is laid out by `src/mushaf/live/layout.ts` rather than photographed.
 *
 * Everything that counts lines counts fifteen (`LINES_PER_PAGE`). The opening
 * pair has fewer, so there the fifteen steps are spread evenly over the lines
 * it has, as the scanned build does for the same two pages.
 */
export const LINE_CUTS_PER_PAGE = 16;

export function lineCutsOf(page: number): number[] | null {
  if (page < 1 || page > 604) return null;
  const { top, pitch, count } = linesOf(page - 1);
  const step = (pitch * count) / 15;
  return Array.from({ length: LINE_CUTS_PER_PAGE }, (_, i) => top + i * step);
}
