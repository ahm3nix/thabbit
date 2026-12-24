/**
 * Reminder time parsing and formatting, kept apart from `reminders.ts` so it can
 * be unit-tested without importing expo-notifications — which registers push
 * listeners on import and warns about Expo Go.
 */
export type ReminderTime = { hour: number; minute: number };

export function parseReminderTime(value: string | undefined): ReminderTime | null {
  if (!value) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export function formatReminderTime({ hour, minute }: ReminderTime): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Every time in a category's reminder column — `"07:00,13:30,17:00"` since
 * 2026-10-24, when a Friday al-Kahf category wanted reminding more than once.
 * A single `"07:00"` is a list of one, so nothing written before had to move.
 * Sorted, de-duplicated, and anything that does not parse is dropped.
 */
export function parseReminderTimes(value: string | null | undefined): ReminderTime[] {
  if (!value) return [];
  const seen = new Map<number, ReminderTime>();
  for (const part of value.split(',')) {
    const t = parseReminderTime(part.trim());
    if (t) seen.set(t.hour * 60 + t.minute, t);
  }
  return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}

/** What goes in the column: null when there are no times, which is the reminder off. */
export function formatReminderTimes(times: readonly ReminderTime[]): string | null {
  const clean = parseReminderTimes(times.map(formatReminderTime).join(','));
  return clean.length ? clean.map(formatReminderTime).join(',') : null;
}

/**
 * Human form for the settings row and every preview line.
 *
 * **`hour12` is forced.** It used to be left to the device, which meant a phone
 * set to a 24-hour clock printed "20:30" — and the times in this app are set on
 * a screen that now asks for them as 8:30 PM. One of the two would have been
 * lying about what had been chosen.
 */
export function displayReminderTime(t: ReminderTime, locale?: string): string {
  const d = new Date();
  d.setHours(t.hour, t.minute, 0, 0);
  return d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hour12: true });
}

/** Morning or afternoon, as the clock face rather than the 24-hour count. */
export type Meridiem = 'am' | 'pm';

/**
 * The same instant as a person reads it off a clock.
 *
 * Midnight is 12 AM and noon is 12 PM — the two the modulus gets wrong if it is
 * written the obvious way, and the two a reminder is most likely to be set to
 * by someone thumbing a stepper down to the bottom of its range.
 */
export function to12Hour(hour: number): { hour: number; meridiem: Meridiem } {
  const meridiem: Meridiem = hour < 12 ? 'am' : 'pm';
  const h = hour % 12;
  return { hour: h === 0 ? 12 : h, meridiem };
}

/** The inverse: what the clock face means on the 24-hour count. */
export function to24Hour(hour: number, meridiem: Meridiem): number {
  const h = hour % 12;
  return meridiem === 'pm' ? h + 12 : h;
}

/** A 12-hour reading put back together, for a stepper or an AM/PM tap. */
export function withMeridiem(t: ReminderTime, meridiem: Meridiem): ReminderTime {
  return { ...t, hour: to24Hour(to12Hour(t.hour).hour, meridiem) };
}

/** The same, for the hour stepper, which counts 1 to 12. */
export function withHour12(t: ReminderTime, hour: number): ReminderTime {
  return { ...t, hour: to24Hour(hour, to12Hour(t.hour).meridiem) };
}
