import { addDays, type DayStr } from '@/lib/dates';
import { TOTAL_PAGES, pagesOfJuz } from '@/lib/mushaf';
import { applyReview, type PageSchedule, type Rating } from '@/lib/srs';
import { today } from '@/state/devClock';

import { db, transaction } from './client';
import { categories, pageState, reviews, slips } from './schema';

/**
 * Fills the database with roughly six months of plausible revision, so the wall,
 * the pace and the activity counts can be judged against realistic data instead
 * of an empty app.
 *
 * Dev only, reachable from Settings → Developer. Deterministic: the same seed
 * produces the same history every time, so a layout question can be re-examined
 * without the data shifting underneath it.
 */

/** Small deterministic PRNG (mulberry32) — no dependency, reproducible runs. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type SeedResult = { days: number; reviews: number; pages: number };

export async function seedSyntheticHistory({
  days = 180,
  seed = 1448,
}: { days?: number; seed?: number } = {}): Promise<SeedResult> {
  const rand = rng(seed);
  const end = today();
  const start = addDays(end, -(days - 1));

  const cats = await db.select().from(categories);
  if (!cats.length) throw new Error('No categories to seed against.');

  const active = cats;

  /**
   * The pages this synthetic reader actually works through: the first 12 juz
   * solid, then thinning out, which is what a hafiz part-way through looks like.
   *
   * This used to be written to the `memorized` table as well as read from. That
   * table is no longer filled by anything — the editor that filled it asked a
   * question nothing in the app ever used — so what is left here is its only
   * real job, which was always to give the seeded reading a plausible shape
   * rather than scattering it evenly over 604 pages.
   */
  const pool: number[] = [];
  for (let juz = 1; juz <= 30; juz++) {
    const chance = juz <= 12 ? 1 : juz <= 20 ? 0.7 : 0.25;
    for (const p of pagesOfJuz(juz)) if (rand() < chance) pool.push(p);
  }

  const rows: {
    page: number;
    categoryId: number;
    vision: 'memory' | 'seeing';
    rating: Rating;
    mistakes: number;
    date: DayStr;
  }[] = [];

  // Track schedules as we go so page_state ends up consistent with the history.
  const schedules = new Map<string, PageSchedule>();

  for (let d = 0; d < days; d++) {
    const date = addDays(start, d);

    // Roughly one rest day a week, so streaks and the heatmap have texture.
    if (rand() < 0.14) continue;

    for (const cat of active) {
      // Not every category every day.
      if (rand() < 0.35) continue;

      const target = cat.dailyGoal > 0 ? cat.dailyGoal : 3;
      const count = Math.max(1, Math.round(target * (0.6 + rand() * 0.8)));
      const vision: 'memory' | 'seeing' = rand() < 0.8 ? 'memory' : 'seeing';

      // Walk forward through the pool, wrapping at the end.
      const startIdx = Math.floor(rand() * pool.length);
      for (let k = 0; k < count; k++) {
        const page = pool[(startIdx + k) % pool.length];
        if (page === undefined) continue;

        const roll = rand();
        const rating: Rating = roll < 0.15 ? 1 : roll < 0.45 ? 2 : 3;
        rows.push({ page, categoryId: cat.id, vision, rating, mistakes: rating === 1 ? 1 + Math.floor(rand() * 3) : 0, date });

        if (cat.countsTowardStrength) {
          const key = `${page}:${vision}`;
          schedules.set(key, applyReview(schedules.get(key) ?? null, { rating, date }));
        }
      }
    }
  }

  await transaction(async () => {
    await db.delete(reviews);
    await db.delete(pageState);

    await db.delete(slips);
    // Slips are rows of their own now, so the seeded count becomes that many.
    for (let i = 0; i < rows.length; i += 100) {
      const batch = rows.slice(i, i + 100);
      if (batch.length) await db.insert(reviews).values(batch.map((r) => ({ ...r, mistakes: 0 })));
    }
    const slipRows = rows.flatMap((r) =>
      Array.from({ length: r.mistakes }, () => ({
        categoryId: r.categoryId,
        vision: r.vision,
        page: r.page,
        line: 1 + Math.floor(rand() * 15),
        date: r.date,
      })),
    );
    for (let i = 0; i < slipRows.length; i += 100) {
      await db.insert(slips).values(slipRows.slice(i, i + 100));
    }

    const stateRows = [...schedules.entries()].map(([key, s]) => {
      const [page, vision] = key.split(':');
      return {
        page: Number(page),
        vision: vision as 'memory' | 'seeing',
        lastDate: s.lastDate,
        rating: s.rating,
        halfLife: s.halfLife,
        reps: s.reps,
        lapses: s.lapses,
        dueDate: s.dueDate,
      };
    });
    for (let i = 0; i < stateRows.length; i += 100) {
      const batch = stateRows.slice(i, i + 100);
      if (batch.length) await db.insert(pageState).values(batch);
    }
  });

  return {
    days,
    reviews: rows.length,
    pages: new Set(rows.map((r) => r.page)).size,
  };
}

/** Empties everything the seed writes, leaving categories and settings alone. */
export async function clearHistory() {
  await transaction(async () => {
    await db.delete(reviews);
    await db.delete(slips);
    await db.delete(pageState);
  });
}

export const SEED_INFO = { totalPages: TOTAL_PAGES };
