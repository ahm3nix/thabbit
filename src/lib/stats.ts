import { addDays, daysBetween, parseDay, type DayStr } from './dates';

/**
 * Stats aggregation, pure so the numbers on screen are testable without a
 * database.
 */

export type DayCount = { date: DayStr; pages: number };

/**
 * A calendar grid for the heatmap: whole weeks, Saturday-first, ending on the
 * week containing today.
 *
 * Saturday leads because the Islamic week does — al-sabt through al-jumu'ah —
 * and a hifz register is kept on that week.
 */
export type HeatCell = { date: DayStr; pages: number; inRange: boolean };

export function heatmapWeeks({
  counts,
  today,
  weeks,
}: {
  counts: Iterable<DayCount>;
  today: DayStr;
  weeks: number;
}): HeatCell[][] {
  const byDate = new Map<DayStr, number>();
  for (const c of counts) byDate.set(c.date, (byDate.get(c.date) ?? 0) + c.pages);

  // Saturday = 6 in JS getDay(); shift so Saturday is column 0.
  const todayCol = (parseDay(today).getDay() + 1) % 7;
  const lastSaturday = addDays(today, -todayCol);
  const firstSaturday = addDays(lastSaturday, -7 * (weeks - 1));

  const grid: HeatCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const row: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(firstSaturday, w * 7 + d);
      row.push({
        date,
        pages: byDate.get(date) ?? 0,
        // Days after today exist in the grid but aren't real yet.
        inRange: daysBetween(date, today) >= 0,
      });
    }
    grid.push(row);
  }
  return grid;
}

/**
 * Maps a day's page count onto a ramp index. Step 0 is reserved for zero, so an
 * empty day never shares a colour with a day that had work in it.
 */
export function heatLevel(pages: number, max: number, steps: number): number {
  if (pages <= 0) return 0;
  if (max <= 0) return 0;
  const top = steps - 1;
  const level = Math.ceil((pages / max) * top);
  return Math.max(1, Math.min(top, level));
}

export type Summary = {
  totalPages: number;
  daysLogged: number;
  perActiveDay: number;
  perCalendarDay: number;
  bestDay: DayCount | null;
};

export function summarize(counts: DayCount[], from: DayStr, today: DayStr): Summary {
  const real = counts.filter((c) => c.pages > 0);
  const totalPages = real.reduce((s, c) => s + c.pages, 0);
  const span = Math.max(1, daysBetween(from, today) + 1);
  const best = real.reduce<DayCount | null>(
    (top, c) => (top === null || c.pages > top.pages ? c : top),
    null,
  );

  return {
    totalPages,
    daysLogged: real.length,
    perActiveDay: real.length ? totalPages / real.length : 0,
    perCalendarDay: totalPages / span,
    bestDay: best,
  };
}

/** Counts per strength band, index 0 (strongest) to 4 (weakest). */
export function bandSpread(bands: Iterable<number | null>): {
  counts: number[];
  unlogged: number;
  total: number;
} {
  const counts = [0, 0, 0, 0, 0];
  let unlogged = 0;
  let total = 0;
  for (const b of bands) {
    total++;
    if (b === null) unlogged++;
    else counts[b]++;
  }
  return { counts, unlogged, total };
}

/**
 * How long a page usually takes, in seconds — the **median**, not the mean.
 *
 * The mean is unusable here and the reason is structural rather than fussy: a
 * page the reader was left open on while its owner answered the door carries
 * twenty minutes, and one such page in a hundred moves a four-minute mean to
 * nearly five. The median does not notice it at all. Reading time is a
 * distribution with a hard floor and no ceiling, which is exactly the shape the
 * median exists for.
 *
 * Null for an empty list — no figure is a better answer than 0, which would read
 * as "your pages take no time".
 */
export function medianSeconds(values: Iterable<number | null>): number | null {
  const sorted = [...values]
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  // An even count takes the mean of the middle pair, which is the ordinary
  // definition and keeps the figure from jumping as a single page is added.
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * That figure as something to read: "4 min", "3 min 20 s", "45 s".
 *
 * Seconds are dropped once there are minutes enough for them not to matter —
 * "7 min 3 s" is precision nobody asked for about a number that is a median of
 * how long somebody sat with a page.
 */
export function describeDuration(seconds: number): { minutes: number; seconds: number } {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  return { minutes, seconds: minutes >= 5 ? 0 : whole % 60 };
}
