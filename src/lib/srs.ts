import { addDays, daysBetween, type DayStr } from './dates';

export type Rating = 1 | 2 | 3;

/**
 * What the schedule makes of a page nobody judged.
 *
 * `reviews.rating` is nullable: reading records itself and does not ask how it
 * went, so most rows carry no verdict. The schedule still has to advance — a
 * page you read is a page you have refreshed, judged or not — and 3 is the
 * number it has always advanced by, because that is the value those rows used
 * to be written with.
 *
 * **One function, so the default lives in one place.** Scattering `?? 3` through
 * the replay and the incremental path is how the two quietly come to disagree,
 * and a half-life that depends on which code path touched it last is a cache
 * that cannot be rebuilt from the log.
 */
export function ratingOrDefault(rating: number | null | undefined): Rating {
  return rating === 1 || rating === 2 || rating === 3 ? rating : 3;
}

export const RATINGS = [
  { v: 1 as Rating, label: 'Weak', ar: 'ضعيف', tone: 'ember' as const },
  { v: 2 as Rating, label: 'Okay', ar: 'متوسط', tone: 'amber' as const },
  { v: 3 as Rating, label: 'Strong', ar: 'متقن', tone: 'leaf' as const },
];

/**
 * Half-life in days granted by a page's *first* review.
 */
const FIRST_HALF_LIFE: Record<Rating, number> = { 1: 2, 2: 5, 3: 10 };

/**
 * How each later review stretches or collapses the existing half-life. Nailing
 * a page repeatedly pushes it out to weeks; fumbling it halves it back down.
 */
const MULTIPLIER: Record<Rating, number> = { 1: 0.5, 2: 1.5, 3: 2.2 };

/** Beyond ~6 months, "due" stops being a useful signal for revision. */
export const MAX_HALF_LIFE = 180;

/**
 * Floor for a fumbled page. Without it, repeated weak ratings would shrink the
 * half-life toward zero and the page would be permanently overdue; the plan's
 * intent is that it collapses back to the weak baseline of 2 days.
 */
export const MIN_HALF_LIFE = 2;

/** Strength at which a page is considered due for revision. */
export const DUE_AT = 0.6;

/**
 * Fraction of a half-life that elapses before strength decays to DUE_AT.
 * 2^-x = 0.6  =>  x = log2(1/0.6) ≈ 0.737
 */
const DUE_FRACTION = Math.log2(1 / DUE_AT);

/**
 * Memory strength, 1 immediately after review decaying toward 0.
 *
 *   strength = 2 ^ (-daysSinceReview / halfLife)
 *
 * The prototype (`hifz-app (1).jsx:138-143`) additionally scaled this by
 * `rating / 3` against a half-life fixed by rating. Now that the half-life is
 * itself adaptive it already encodes how well the page has been going, so
 * keeping the multiplier would count rating twice.
 */
export function strengthOf(lastDate: DayStr, halfLife: number, today: DayStr): number {
  const days = Math.max(0, daysBetween(lastDate, today));
  return 2 ** (-days / halfLife);
}

export function nextHalfLife(prev: number | null, rating: Rating): number {
  const raw = prev === null ? FIRST_HALF_LIFE[rating] : prev * MULTIPLIER[rating];
  return Math.min(MAX_HALF_LIFE, Math.max(MIN_HALF_LIFE, raw));
}

export function dueDateFrom(lastDate: DayStr, halfLife: number): DayStr {
  return addDays(lastDate, Math.max(1, Math.round(halfLife * DUE_FRACTION)));
}

export function isDue(dueDate: DayStr, today: DayStr): boolean {
  return daysBetween(dueDate, today) >= 0;
}

/**
 * The five colour bands the Mushaf Wall fades along, 0 = strongest.
 * `null` means the page has no review history at all.
 *
 * Thresholds are the prototype's `tileColor` (`hifz-app (1).jsx:144-151`)
 * unchanged; only the mapping to actual colours moved out, so this stays pure
 * and the theme can supply light and dark ramps.
 */
export type StrengthBand = 0 | 1 | 2 | 3 | 4;

export function strengthBand(strength: number | null): StrengthBand | null {
  if (strength === null) return null;
  if (strength >= 0.6) return 0;
  if (strength >= 0.45) return 1;
  if (strength >= 0.3) return 2;
  if (strength >= 0.15) return 3;
  return 4;
}

export type PageSchedule = {
  lastDate: DayStr;
  rating: Rating;
  halfLife: number;
  reps: number;
  lapses: number;
  dueDate: DayStr;
};

/**
 * Folds one review into a page's schedule. `prev` is null for a page reviewed
 * for the first time. A weak rating counts as a lapse.
 */
export function applyReview(
  prev: PageSchedule | null,
  review: { rating: Rating; date: DayStr },
): PageSchedule {
  const halfLife = nextHalfLife(prev?.halfLife ?? null, review.rating);
  return {
    lastDate: review.date,
    rating: review.rating,
    halfLife,
    reps: (prev?.reps ?? 0) + 1,
    lapses: (prev?.lapses ?? 0) + (review.rating === 1 ? 1 : 0),
    dueDate: dueDateFrom(review.date, halfLife),
  };
}

/**
 * Rebuilds a page's schedule from its whole surviving history, oldest first.
 * Returns null when nothing is left, which means the page has no schedule at all
 * and its `page_state` row should go.
 *
 * `page_state` is a cache derived from `reviews`, so any operation that removes
 * *some* reviews — deleting one mis-tap, clearing a single category, clearing a
 * few pages — has to replay what remains rather than guess. Editing the cached
 * numbers in place cannot work: half-life is path-dependent, so removing a review
 * from the middle changes every value after it.
 */
export function replaySchedule(
  reviews: readonly { rating: Rating; date: DayStr }[],
): PageSchedule | null {
  let schedule: PageSchedule | null = null;
  for (const review of reviews) schedule = applyReview(schedule, review);
  return schedule;
}
