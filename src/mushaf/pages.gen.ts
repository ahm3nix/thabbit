/**
 * The public build draws its pages, so there are no page images to bundle —
 * every page is available, and none has a source. See `pages.gen.ts`.
 */
export const MUSHAF_TOTAL_PAGES = 604;

export const MUSHAF_AVAILABLE_PAGES = 604;

export function mushafPageSource(_page: number): number | undefined {
  return undefined;
}
