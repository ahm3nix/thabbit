import { and, desc, gte, isNotNull } from 'drizzle-orm';
import { useEffect, useMemo } from 'react';

import { parseSolid, serializeSolid, SOLID_KEY, withSolid } from '@/lib/solid';
import { type Rating } from '@/lib/srs';

import { db, transaction } from './client';
import { getSetting, putSetting, useSettings } from './settings';
import { reviews } from './schema';

/**
 * The Solid mark, on disk. See `src/lib/solid.ts` for why it is one set for
 * the whole mushaf and why it is not read off `reviews.rating`.
 */

/** Sets or clears the mark on one page. */
export async function setSolid(page: number, on: boolean): Promise<void> {
  // One set for every page, so read and written as one save: two marks at once must both stay.
  await transaction(async () => {
    await putSetting(SOLID_KEY, withSolid(await getSetting(SOLID_KEY), page, on));
  });
}

/**
 * What a verdict does to the mark: Solid sets it, Shaky or Okay clears it, and
 * no verdict leaves it alone. The reader's chips and the tasmee' bar both come
 * through here, by way of `rateReview` and `recordTasmee`.
 */
export async function solidFromRating(page: number, rating: Rating | null): Promise<void> {
  if (rating === null) return;
  await setSolid(page, rating === 3);
}

/**
 * Ratings were honest from the 2026-09-11 build on (migration 0011); before
 * that every row held a 3 that nobody chose.
 */
const HONEST_FROM = '2026-09-11';

/**
 * The first time the mark is looked for, it is filled from the verdicts given
 * since ratings became honest: a page whose latest verdict was Solid starts
 * marked. Without this, everything already rated Solid in the reader would be
 * missing from the board the day the board learned to show it.
 *
 * Runs once — after it, the setting exists (even empty) and the mark is only
 * changed by the user.
 */
export async function seedSolidOnce(): Promise<void> {
  if ((await getSetting(SOLID_KEY)) !== undefined) return;
  const rows = await db
    .select({ page: reviews.page, rating: reviews.rating })
    .from(reviews)
    .where(and(isNotNull(reviews.rating), gte(reviews.createdAt, HONEST_FROM)))
    .orderBy(desc(reviews.id));
  const latest = new Map<number, number>();
  for (const r of rows) if (!latest.has(r.page)) latest.set(r.page, r.rating!);
  const solid = [...latest].filter(([, rating]) => rating === 3).map(([page]) => page);
  // Checked again: the reader may have written a mark while the query ran.
  if ((await getSetting(SOLID_KEY)) !== undefined) return;
  await putSetting(SOLID_KEY, serializeSolid(solid));
}

/** Live set of the marked pages, seeded on first use. */
export function useSolidPages(): Set<number> {
  const settings = useSettings();
  const value = settings.get(SOLID_KEY);
  useEffect(() => {
    void seedSolidOnce();
  }, []);
  return useMemo(() => parseSolid(value), [value]);
}
