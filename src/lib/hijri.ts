import { addDays, parseDay, type DayStr } from './dates';

export type HijriDate = { year: number; month: number; day: number };

export const HIJRI_MONTHS = [
  'Muharram',
  'Safar',
  "Rabi' al-Awwal",
  "Rabi' al-Thani",
  'Jumada al-Awwal',
  'Jumada al-Thani',
  'Rajab',
  "Sha'ban",
  'Ramadan',
  'Shawwal',
  "Dhu al-Qi'dah",
  'Dhu al-Hijjah',
] as const;

export const HIJRI_MONTHS_AR = [
  'محرم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوال',
  'ذو القعدة',
  'ذو الحجة',
] as const;

function gregorianToJulianDay(y: number, m: number, d: number): number {
  const a = Math.floor((14 - m) / 12);
  const y2 = y + 4800 - a;
  const m2 = m + 12 * a - 3;
  return (
    d +
    Math.floor((153 * m2 + 2) / 5) +
    365 * y2 +
    Math.floor(y2 / 4) -
    Math.floor(y2 / 100) +
    Math.floor(y2 / 400) -
    32045
  );
}

/**
 * Tabular ("Kuwaiti") arithmetic Islamic calendar. Used as the fallback when the
 * JS engine has no ICU calendar support — Hermes builds vary, so this can't be
 * assumed. Arithmetic calendars can differ from an observed month start by a
 * day, which is unavoidable for any offline conversion.
 */
export function tabularHijri(day: DayStr): HijriDate {
  const d = parseDay(day);
  const jd = gregorianToJulianDay(d.getFullYear(), d.getMonth() + 1, d.getDate());

  const l0 = jd - 1948440 + 10632;
  const n = Math.floor((l0 - 1) / 10631);
  let l = l0 - 10631 * n + 354;
  const j =
    Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) +
    Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
  l =
    l -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29;
  const month = Math.floor((24 * l) / 709);
  const dayOfMonth = l - Math.floor((709 * month) / 24);
  const year = 30 * n + j - 30;

  return { year, month, day: dayOfMonth };
}

/**
 * Umm al-Qura via the platform's calendar data when the engine provides it,
 * since that's the civil standard most huffaz will recognise, falling back to
 * the arithmetic calendar otherwise.
 */
export function hijriOf(day: DayStr, offset = 0): HijriDate {
  // Moved by whole days before converting, so a month boundary moves with it.
  if (offset) day = addDays(day, offset);
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      timeZone: 'UTC',
    }).formatToParts(new Date(`${day}T12:00:00Z`));

    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const year = get('year');
    const month = get('month');
    const dayOfMonth = get('day');

    if (
      Number.isFinite(year) &&
      Number.isFinite(month) &&
      Number.isFinite(dayOfMonth) &&
      month >= 1 &&
      month <= 12 &&
      dayOfMonth >= 1 &&
      dayOfMonth <= 30
    ) {
      return { year, month, day: dayOfMonth };
    }
  } catch {
    // No ICU calendar support in this engine.
  }
  return tabularHijri(day);
}

/**
 * Days to move the Hijri date by, to match the moon as it was sighted where the
 * user lives.
 *
 * Umm al-Qura is a calculated calendar, Saudi Arabia's; Pakistan and India
 * begin their months by local sighting and are often a day behind it, and the
 * arithmetic fallback can be a day off either way. Nothing offline can know
 * which, so the user says. A settings row, so a backup carries it.
 */
export const HIJRI_OFFSET_KEY = 'hijri_offset';
export const HIJRI_OFFSETS = [-2, -1, 0, 1, 2] as const;

/** The saved adjustment, or 0 for anything absent or out of range. */
export function parseHijriOffset(value: string | undefined): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= -2 && n <= 2 ? n : 0;
}

export function formatHijri(h: HijriDate): string {
  return `${h.day} ${HIJRI_MONTHS[h.month - 1]} ${h.year}`;
}

export function formatHijriAr(h: HijriDate): string {
  return `${h.day} ${HIJRI_MONTHS_AR[h.month - 1]} ${h.year}`;
}
