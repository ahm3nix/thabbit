import { create } from 'zustand';

import { addDays, type DayStr } from '@/lib/dates';
import { dayAt, msUntilDayTurns, type FajrOf } from '@/lib/dayStart';
import { prayerDay, type PrayerConfig } from '@/lib/prayer';

/**
 * The app's notion of "today", with a dev-only offset.
 *
 * Page decay, due dates and streaks are invisible until days actually pass,
 * which makes them impossible to check on a device in one sitting. The dev
 * screen uses this to push the clock forward so tiles visibly fade and pages
 * fall due.
 *
 * The offset is never persisted, and reviews are stamped with whatever `today()`
 * returns — so a shifted clock writes genuinely shifted data rather than faking
 * the display. Shift back to 0 and the data stays where it was written.
 *
 * Lives in a store rather than a module variable so screens re-render when it
 * changes.
 */
type DevClock = {
  dayOffset: number;
  /**
   * The real calendar day as last seen — not read for its value, only
   * subscribed to, so `useToday` re-renders when the day turns. See
   * `refreshToday`.
   */
  realDay: DayStr;
  /**
   * Where Fajr is worked out from, so the day can begin there (`dayStart.ts`).
   * Null until a place is set, and then the day turns at midnight. Boot keeps
   * it in step with the prayer settings.
   */
  fajrPlace: PrayerConfig | null;
  setDayOffset: (days: number) => void;
  shift: (days: number) => void;
  reset: () => void;
};

export const useDevClock = create<DevClock>((set) => ({
  dayOffset: 0,
  realDay: dayAt(new Date(), null),
  fajrPlace: null,
  setDayOffset: (days) => set({ dayOffset: Math.trunc(days) }),
  shift: (days) => set((s) => ({ dayOffset: s.dayOffset + Math.trunc(days) })),
  reset: () => set({ dayOffset: 0 }),
}));

/** One Fajr per day per place, so a render that asks for today does not redo the astronomy. */
let fajrCache: { config: PrayerConfig | null; byDay: Map<DayStr, Date> } = { config: null, byDay: new Map() };

function fajrOf(): FajrOf | null {
  const config = useDevClock.getState().fajrPlace;
  if (!config) return null;
  if (fajrCache.config !== config) fajrCache = { config, byDay: new Map() };
  const byDay = fajrCache.byDay;
  return (day) => {
    let at = byDay.get(day);
    if (!at) {
      at = prayerDay(config, day).fajr;
      byDay.set(day, at);
    }
    return at;
  };
}

/** The day the clock is in now, Fajr to Fajr when a place is set. */
function realDayNow(now: Date = new Date()): DayStr {
  return dayAt(now, fajrOf());
}

/**
 * Sets the place Fajr is read from — or clears it — and moves the day over if
 * that changes which day it is. A no-op when nothing about the place changed,
 * so Boot can call it on every settings update.
 */
export function setFajrPlace(config: PrayerConfig | null): void {
  const prev = useDevClock.getState().fajrPlace;
  const same =
    prev === config ||
    (prev !== null &&
      config !== null &&
      prev.place.lat === config.place.lat &&
      prev.place.lng === config.place.lng &&
      prev.method === config.method &&
      prev.madhab === config.madhab);
  if (same) return;
  useDevClock.setState({ fajrPlace: config });
  refreshToday();
}

/** Non-reactive read, for write paths and other non-component code. */
export function today(): DayStr {
  const real = realDayNow();
  const offset = useDevClock.getState().dayOffset;
  return offset === 0 ? real : addDays(real, offset);
}

/**
 * Tells every `useToday` screen that the calendar may have moved on.
 *
 * `useToday` used to read the clock only when its screen happened to render,
 * and nothing renders Today or Tracking when the app comes back from a night in
 * memory — so the morning opened on yesterday's "read today", target kept and
 * all, until something was written. Boot calls this on every return to the
 * foreground and from a timer at the day's turn (Fajr, or midnight). A no-op when the day is unchanged,
 * so calling it often costs nothing.
 */
export function refreshToday(now: Date = new Date()): void {
  const day = realDayNow(now);
  if (useDevClock.getState().realDay !== day) useDevClock.setState({ realDay: day });
}

/** Milliseconds from `now` until just after the next local midnight. */
export function msUntilMidnight(now: Date = new Date()): number {
  return msUntilDayTurns(now, null);
}

/** Milliseconds until just after the day next turns — at Fajr, or midnight without a place. */
export function msUntilNextDay(now: Date = new Date()): number {
  return msUntilDayTurns(now, fajrOf());
}

/**
 * Reactive read, so a screen re-renders when the dev clock moves or the day
 * turns (see `refreshToday`). The value still comes from the clock itself, so a
 * render that happens before the refresh is never behind it.
 */
export function useToday(): DayStr {
  const offset = useDevClock((s) => s.dayOffset);
  useDevClock((s) => s.realDay);
  useDevClock((s) => s.fajrPlace);
  const real = realDayNow();
  return offset === 0 ? real : addDays(real, offset);
}
