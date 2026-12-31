import { CalculationMethod, Coordinates, HighLatitudeRule, Madhab, PrayerTimes } from 'adhan';

import { addDays, parseDay, type DayStr } from './dates';
import { hijriOf } from './hijri';

/**
 * Prayer times, worked out on the phone from where it is.
 *
 * No server: `adhan` is the astronomy, and the only input from outside is a
 * latitude and longitude taken once from the GPS and kept. Pure, so jest can
 * check it — the location itself is fetched in `src/db/prayer.ts`.
 *
 * Kept in the settings table, one short row each, so a backup carries them:
 *
 *   prayer_loc      24.8607,67.0011|Karachi|PK
 *   prayer_method   karachi
 *   prayer_madhab   hanafi
 *   prayer_alert    on             (absent or empty means off)
 *   prayer_alert_which fajr,maghrib (absent means all five)
 */

export const PRAYER_LOC_KEY = 'prayer_loc';
export const PRAYER_METHOD_KEY = 'prayer_method';
export const PRAYER_MADHAB_KEY = 'prayer_madhab';
export const PRAYER_ALERT_KEY = 'prayer_alert';
export const PRAYER_ALERT_WHICH_KEY = 'prayer_alert_which';

export const PRAYERS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type PrayerName = (typeof PRAYERS)[number];
/** Sunrise is a time to know, not a prayer to be called to. */
export const ALERT_PRAYERS: PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

/**
 * Which prayers the adhan rings for — some want Fajr alone, or no Dhuhr while
 * at work. Absent, empty or unreadable means all five: the switch is what turns
 * the adhan off, and a row that names nothing it knows must not silence it.
 * Always in prayer order, whatever order the row holds.
 */
export function parseAlertPrayers(value: string | undefined): PrayerName[] {
  const named = new Set((value ?? '').split(','));
  const picked = ALERT_PRAYERS.filter((p) => named.has(p));
  return picked.length ? picked : [...ALERT_PRAYERS];
}

export function serializeAlertPrayers(prayers: readonly PrayerName[]): string {
  return ALERT_PRAYERS.filter((p) => prayers.includes(p)).join(',');
}

/**
 * The chosen set with one prayer switched, never down to none — turning the
 * adhan off altogether is the switch's job, and a set of nothing would read as
 * "all five" on the next launch.
 */
export function toggleAlertPrayer(prayers: readonly PrayerName[], prayer: PrayerName): PrayerName[] {
  const next = prayers.includes(prayer) ? prayers.filter((p) => p !== prayer) : [...prayers, prayer];
  return next.length ? ALERT_PRAYERS.filter((p) => next.includes(p)) : [...prayers];
}

export const METHODS = [
  'karachi',
  'mwl',
  'ummAlQura',
  'egyptian',
  'dubai',
  'qatar',
  'kuwait',
  'singapore',
  'turkey',
  'tehran',
  'northAmerica',
  'moonsighting',
] as const;
export type Method = (typeof METHODS)[number];
export type MadhabName = 'hanafi' | 'shafi';

const PARAMS: Record<Method, () => ReturnType<typeof CalculationMethod.Karachi>> = {
  karachi: CalculationMethod.Karachi,
  mwl: CalculationMethod.MuslimWorldLeague,
  ummAlQura: CalculationMethod.UmmAlQura,
  egyptian: CalculationMethod.Egyptian,
  dubai: CalculationMethod.Dubai,
  qatar: CalculationMethod.Qatar,
  kuwait: CalculationMethod.Kuwait,
  singapore: CalculationMethod.Singapore,
  turkey: CalculationMethod.Turkey,
  tehran: CalculationMethod.Tehran,
  northAmerica: CalculationMethod.NorthAmerica,
  moonsighting: CalculationMethod.MoonsightingCommittee,
};

export type PrayerPlace = { lat: number; lng: number; place: string; country: string };

export function parsePlace(value: string | undefined): PrayerPlace | null {
  if (!value) return null;
  const [coords, place = '', country = ''] = value.split('|');
  const [lat, lng] = (coords ?? '').split(',').map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, place, country };
}

export function serializePlace(p: PrayerPlace): string {
  // Two decimals is about a kilometre: a few seconds of a prayer time. The place
  // goes into every backup, so it should not point at a house.
  const clean = (s: string) => s.replace(/[|\n]/g, ' ').slice(0, 60);
  return `${p.lat.toFixed(2)},${p.lng.toFixed(2)}|${clean(p.place)}|${clean(p.country).slice(0, 2)}`;
}

/** A saved place, rounded as `serializePlace` rounds it. Anything unreadable is left as it is. */
export function coarsePlace(value: string): string {
  const p = parsePlace(value);
  return p ? serializePlace(p) : value;
}

/**
 * The method the country itself mostly uses, until somebody picks another.
 * South Asia and Turkey are Hanafi for 'asr; elsewhere the later shadow is the
 * exception, so the default there is the earlier one.
 */
export function defaultMethod(country: string): Method {
  switch (country.toUpperCase()) {
    case 'PK':
    case 'IN':
    case 'BD':
    case 'AF':
      return 'karachi';
    case 'SA':
    case 'YE':
      return 'ummAlQura';
    case 'AE':
      return 'dubai';
    case 'QA':
    case 'BH':
      return 'qatar';
    case 'KW':
      return 'kuwait';
    case 'EG':
    case 'SD':
    case 'LY':
    case 'DZ':
      return 'egyptian';
    case 'SG':
    case 'MY':
    case 'ID':
    case 'BN':
      return 'singapore';
    case 'TR':
      return 'turkey';
    case 'IR':
      return 'tehran';
    case 'US':
    case 'CA':
      return 'northAmerica';
    case 'GB':
    case 'IE':
      return 'moonsighting';
    default:
      return 'mwl';
  }
}

export function defaultMadhab(country: string): MadhabName {
  return ['PK', 'IN', 'BD', 'AF', 'TR'].includes(country.toUpperCase()) ? 'hanafi' : 'shafi';
}

export function parseMethod(value: string | undefined, country: string): Method {
  return (METHODS as readonly string[]).includes(value ?? '') ? (value as Method) : defaultMethod(country);
}

export function parseMadhab(value: string | undefined, country: string): MadhabName {
  return value === 'hanafi' || value === 'shafi' ? value : defaultMadhab(country);
}

export type PrayerConfig = { place: PrayerPlace; method: Method; madhab: MadhabName };

export type PrayerDay = Record<PrayerName, Date>;

/** The six times for one calendar day, as instants. */
export function prayerDay({ place, method, madhab }: PrayerConfig, day: DayStr): PrayerDay {
  const coords = new Coordinates(place.lat, place.lng);
  const params = PARAMS[method]();
  params.madhab = madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  params.highLatitudeRule = HighLatitudeRule.recommended(coords);
  const t = new PrayerTimes(coords, parseDay(day), params);
  return {
    fajr: t.fajr,
    sunrise: t.sunrise,
    dhuhr: t.dhuhr,
    asr: t.asr,
    maghrib: t.maghrib,
    isha: t.isha,
  };
}

/** The next time still to come, today or else tomorrow's fajr. */
export function nextPrayer(
  config: PrayerConfig,
  today: DayStr,
  now: Date,
): { name: PrayerName; at: Date } {
  const times = prayerDay(config, today);
  for (const name of PRAYERS) {
    if (times[name].getTime() > now.getTime()) return { name, at: times[name] };
  }
  return { name: 'fajr', at: prayerDay(config, addDays(today, 1)).fajr };
}

/** The prayer whose time it is now, or null before fajr and between sunrise and dhuhr. */
export function currentPrayer(config: PrayerConfig, today: DayStr, now: Date): PrayerName | null {
  const times = prayerDay(config, today);
  let current: PrayerName | null = null;
  for (const name of PRAYERS) {
    if (times[name].getTime() <= now.getTime()) current = name;
  }
  return current === 'sunrise' ? null : current;
}

/**
 * Which of the five cells to light, and which to ring.
 *
 * The card used to fill the prayer whose time it *is*, which is nothing at all
 * between sunrise and Dhuhr — reported on device, 2026-10-16: "Next: Dhuhr" at
 * the top and no Dhuhr lit underneath. The cell that answers "what's next" is
 * the one to fill; the one in progress keeps an outline.
 *
 * Between Fajr and sunrise the next *event* is sunrise, which is not a prayer
 * and has no cell. Fajr is still being prayed then, and its time ends at
 * sunrise, so Fajr is the one lit. After Isha it is tomorrow's Fajr.
 */
export function highlightPrayer(
  config: PrayerConfig,
  today: DayStr,
  now: Date,
): { filled: PrayerName; tomorrow: boolean; current: PrayerName | null } {
  const next = nextPrayer(config, today, now);
  const current = currentPrayer(config, today, now);
  if (next.name === 'sunrise') return { filled: 'fajr', tomorrow: false, current };
  const tomorrow = next.name === 'fajr' && next.at.getTime() > prayerDay(config, today).isha.getTime();
  return { filled: next.name, tomorrow, current };
}

export const PRAYER_ALERT_PREFIX = 'hifz-prayer-';
/**
 * Days of adhan alerts kept queued. Five a day, so a week is thirty-five — on
 * top of the reading reminders' own budget, and far under Android's 500. The
 * queue is refilled on every return to the app, as the reminders' is.
 */
export const PRAYER_ALERT_DAYS = 7;

export type PlannedPrayerAlert = { identifier: string; prayer: PrayerName; day: DayStr; at: Date };

/** One one-shot alert per chosen prayer per day, from the next one on. */
export function planPrayerAlerts(
  config: PrayerConfig,
  today: DayStr,
  now: Date,
  days = PRAYER_ALERT_DAYS,
  which: readonly PrayerName[] = ALERT_PRAYERS,
): PlannedPrayerAlert[] {
  const out: PlannedPrayerAlert[] = [];
  for (let i = 0; i < days; i += 1) {
    const day = addDays(today, i);
    const times = prayerDay(config, day);
    for (const prayer of ALERT_PRAYERS) {
      if (!which.includes(prayer)) continue;
      const at = times[prayer];
      // A one-shot alarm in the past fires at once rather than expiring.
      if (at.getTime() <= now.getTime()) continue;
      out.push({ identifier: `${PRAYER_ALERT_PREFIX}${prayer}@${day}`, prayer, day, at });
    }
  }
  return out;
}

/** `h:MM AM`, as the reminders are read — see `displayReminderTime`. */
export function formatPrayerTime(at: Date, locale: string): string {
  return at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hour12: true });
}

/**
 * Ishraq and the two Eid prayers — asked for on 2026-10-16: "in Fajr prayer add
 * Ishraq, also Eid prayers".
 *
 * Neither has an adhan, and neither has a calculated time in the way the five
 * do. Ishraq is prayed once the sun has risen a spear's length: a fixed number
 * of minutes after sunrise, commonly 15 or 20, and offered as a choice
 * (`prayer_ishraq_min`, default 20). The Eid prayer is at whatever time the
 * local masjid holds it; the app shows the earliest it can be (Ishraq) until
 * the user sets their masjid's time (`prayer_eid_time`, HH:MM).
 */
export const PRAYER_ISHRAQ_KEY = 'prayer_ishraq_min';
export const PRAYER_EID_TIME_KEY = 'prayer_eid_time';
/**
 * Iqama and Jumu'ah — asked for on 2026-11-23: "after the adhan there is the
 * iqama, when the jama'ah stands … add a between time which we can change, and
 * add Jumu'ah". The iqama is a number of minutes after each adhan, so it moves
 * with the adhan through the year (his pick over a fixed clock time). Jumu'ah
 * is the masjid's own clock time, since no calculation gives it; until it is
 * set, Friday's Dhuhr iqama stands in for it.
 *
 *   prayer_iqama          fajr=20,dhuhr=15,asr=15,maghrib=5,isha=10
 *   prayer_jumuah_time    HH:MM, or '' for Friday's Dhuhr iqama
 *   prayer_iqama_remind   the prayers whose iqama gets a reminder, comma-separated;
 *                         unset means all five, '' means none
 */
export const PRAYER_IQAMA_KEY = 'prayer_iqama';
export const PRAYER_JUMUAH_TIME_KEY = 'prayer_jumuah_time';
export const PRAYER_IQAMA_REMIND_KEY = 'prayer_iqama_remind';
export const IQAMA_MAX_MIN = 90;
export type Iqama = Record<PrayerName, number>;
export const IQAMA_DEFAULT: Iqama = { fajr: 20, sunrise: 0, dhuhr: 15, asr: 15, maghrib: 5, isha: 10 };

export function parseIqama(value: string | undefined): Iqama {
  const out = { ...IQAMA_DEFAULT };
  for (const pair of (value ?? '').split(',')) {
    const [k, v] = pair.split('=');
    const n = Number(v);
    if (ALERT_PRAYERS.includes(k as PrayerName) && v !== '' && Number.isInteger(n) && n >= 0 && n <= IQAMA_MAX_MIN) {
      out[k as PrayerName] = n;
    }
  }
  return out;
}

export function serializeIqama(iqama: Iqama): string {
  return ALERT_PRAYERS.map((p) => `${p}=${iqama[p]}`).join(',');
}

export function parseIqamaRemind(value: string | undefined): PrayerName[] {
  if (value === undefined) return [...ALERT_PRAYERS];
  const on = new Set(value.split(','));
  return ALERT_PRAYERS.filter((p) => on.has(p));
}

export function isFriday(day: DayStr): boolean {
  return parseDay(day).getDay() === 5;
}

/**
 * When the jama'ah stands for `prayer` on `day`: the adhan plus its minutes —
 * or, for Dhuhr on a Friday, Jumu'ah at the masjid's time when one is set.
 */
export function iqamaAt(
  day: DayStr,
  times: Pick<PrayerDay, PrayerName>,
  prayer: PrayerName,
  iqama: Iqama,
  jumuah: string | undefined,
): Date {
  if (prayer === 'dhuhr' && isFriday(day)) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(jumuah ?? '');
    if (m) {
      const d = parseDay(day);
      d.setHours(Number(m[1]), Number(m[2]), 0, 0);
      return d;
    }
  }
  return new Date(times[prayer].getTime() + iqama[prayer] * 60_000);
}

/** Tahajjud at the user's own time (HH:MM); '' is the start of the last third. */
export const PRAYER_TAHAJJUD_TIME_KEY = 'prayer_tahajjud_time';
export const ISHRAQ_CHOICES = [15, 20] as const;

export function parseIshraqMinutes(value: string | undefined): number {
  const n = Number(value);
  return (ISHRAQ_CHOICES as readonly number[]).includes(n) ? n : 20;
}

export function ishraqAt(day: Pick<PrayerDay, 'sunrise'>, minutes: number): Date {
  return new Date(day.sunrise.getTime() + minutes * 60_000);
}

/**
 * When the last third of the night begins — the time shown for Tahajjud.
 *
 * Asked for on 2026-10-16. Tahajjud may be prayed any time after Isha before
 * Fajr; the time the app names is the start of the last third, because that is
 * the part of the night the Prophet ﷺ named: "Our Lord comes down every night
 * to the nearest heaven when the last third of the night remains" (Bukhari
 * 1145). The night is reckoned from this evening's Maghrib to tomorrow's Fajr,
 * so the moment falls in the small hours of the next calendar day.
 */
export function tahajjudAt(tonight: Pick<PrayerDay, 'maghrib'>, tomorrow: Pick<PrayerDay, 'fajr'>, saved?: string): Date {
  // The user's own time, when set (asked for on 2026-11-23: "it is on a fixed
  // time, make it custom"). An evening time (noon or later) falls on tonight's
  // date, a small-hours time on tomorrow's, so 23:30 and 03:00 both land inside
  // the same night.
  const m = /^(\d{1,2}):(\d{2})$/.exec(saved ?? '');
  if (m) {
    const hour = Number(m[1]);
    const d = new Date((hour >= 12 ? tonight.maghrib : tomorrow.fajr).getTime());
    d.setHours(hour, Number(m[2]), 0, 0);
    return d;
  }
  const start = tonight.maghrib.getTime();
  return new Date(start + ((tomorrow.fajr.getTime() - start) * 2) / 3);
}

/**
 * The Tahajjud time to show now: tonight's, or — in the small hours before
 * Fajr — the night still under way, which began at yesterday's Maghrib.
 */
export function tahajjudFor(config: PrayerConfig, today: DayStr, now: Date, saved?: string): Date {
  const times = prayerDay(config, today);
  if (now.getTime() < times.fajr.getTime()) return tahajjudAt(prayerDay(config, addDays(today, -1)), times, saved);
  return tahajjudAt(times, prayerDay(config, addDays(today, 1)), saved);
}

export type EidKind = 'fitr' | 'adha';

/** Which Eid falls on `day`, by the Hijri date with the user's offset: 1 Shawwal, 10 Dhu al-Hijjah. */
export function eidOn(day: DayStr, hijriOffset = 0): EidKind | null {
  const h = hijriOf(day, hijriOffset);
  if (h.month === 10 && h.day === 1) return 'fitr';
  if (h.month === 12 && h.day === 10) return 'adha';
  return null;
}

/** The next Eid within `within` days from `today` (0 = today), or null. */
export function eidSoon(today: DayStr, hijriOffset = 0, within = 3): { kind: EidKind; inDays: number; day: DayStr } | null {
  for (let i = 0; i <= within; i++) {
    const day = addDays(today, i);
    const kind = eidOn(day, hijriOffset);
    if (kind) return { kind, inDays: i, day };
  }
  return null;
}

/** The Eid prayer's time on `day`: the masjid's, when set, else the earliest it can be. */
export function eidPrayerAt(day: DayStr, prayers: Pick<PrayerDay, 'sunrise'>, saved: string | undefined, ishraqMinutes: number): Date {
  const m = /^(\d{1,2}):(\d{2})$/.exec(saved ?? '');
  if (m) {
    const d = parseDay(day);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return d;
  }
  return ishraqAt(prayers, ishraqMinutes);
}
