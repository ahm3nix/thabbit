import { TOTAL_PAGES } from './mushaf';

/**
 * The pages marked **Solid**: one set for the whole mushaf, not one per
 * category.
 *
 * Asked for in these words on 2026-10-03: a page "marked as solid in the
 * Qur'an" should show on the board "in all categories", and he should be able
 * to take the mark off again. A page is solid in your memory, not solid under
 * Sabaq and shaky under Muraja'ah, so the mark lives beside the categories
 * rather than inside any of them.
 *
 * **Why not read it off `reviews.rating`.** Before migration 0011 every row was
 * written with a 3, so "the last rating was Strong" is true of every page read
 * before 2026-09-11 and means nothing. A mark the user set is the only honest
 * source, so it is kept as one: the reader's Solid chip sets it, a Shaky or
 * Okay verdict clears it, and the page sheet on Tracking sets or clears it by
 * hand.
 *
 * **Stored as a bitmap in one setting.** The settings table is already in every
 * backup, and its values are capped at 1000 characters by `backupFormat`. A
 * comma list of page numbers passes that at about 250 pages; 604 bits in hex is
 * 151 characters whatever is marked.
 */

export const SOLID_KEY = 'solid_pages';

const NIBBLES = Math.ceil(TOTAL_PAGES / 4);

export function parseSolid(value: string | undefined): Set<number> {
  const out = new Set<number>();
  if (!value || !/^[0-9a-f]+$/.test(value)) return out;
  for (let i = 0; i < value.length && i < NIBBLES; i++) {
    const n = parseInt(value[i], 16);
    for (let b = 0; b < 4; b++) {
      const page = i * 4 + b + 1;
      if (n & (1 << b) && page <= TOTAL_PAGES) out.add(page);
    }
  }
  return out;
}

export function serializeSolid(pages: Iterable<number>): string {
  const nibbles = new Array<number>(NIBBLES).fill(0);
  for (const page of pages) {
    if (!Number.isInteger(page) || page < 1 || page > TOTAL_PAGES) continue;
    const i = page - 1;
    nibbles[i >> 2] |= 1 << (i & 3);
  }
  return nibbles.map((n) => n.toString(16)).join('');
}

/** The stored value with one page switched on or off. */
export function withSolid(value: string | undefined, page: number, on: boolean): string {
  const set = parseSolid(value);
  if (on) set.add(page);
  else set.delete(page);
  return serializeSolid(set);
}
