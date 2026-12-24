import { Coordinates, Qibla } from 'adhan';

/**
 * The direction of the Ka'bah, and how far the phone has to turn to face it.
 *
 * Pure, so jest can check it; the compass itself is read in `app/qibla.tsx`.
 * `adhan` does the spherical trigonometry — the great-circle bearing from the
 * saved place to Makkah — the same library the prayer times come from.
 */

/** Degrees clockwise from true north, 0–360. */
export function qiblaBearing(lat: number, lng: number): number {
  return normalize(Qibla(new Coordinates(lat, lng)));
}

/** Within this many degrees either side counts as facing the qibla. */
export const FACING_DEGREES = 5;

/**
 * How far to turn from `heading` to face `bearing`: positive is to the right
 * (clockwise), negative to the left, never more than half a turn.
 */
export function turnBy(heading: number, bearing: number): number {
  const d = normalize(bearing - heading);
  return d > 180 ? d - 360 : d;
}

export function isFacing(heading: number, bearing: number): boolean {
  return Math.abs(turnBy(heading, bearing)) <= FACING_DEGREES;
}

/**
 * A compass reading eased toward the next one, the short way round.
 *
 * Raw headings jitter by a few degrees a reading, and averaging them as plain
 * numbers sends the needle the long way round whenever north is crossed — 359
 * and 1 average to 180. `alpha` is how much of the new reading is taken.
 */
export function easeHeading(previous: number | null, next: number, alpha = 0.25): number {
  if (previous === null) return normalize(next);
  return normalize(previous + turnBy(previous, next) * alpha);
}

export function normalize(degrees: number): number {
  const d = degrees % 360;
  return d < 0 ? d + 360 : d;
}
