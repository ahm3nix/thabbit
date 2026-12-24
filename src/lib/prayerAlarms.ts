import { APP_SCHEME } from '@/mushaf/edition';

import { addDays, type DayStr } from './dates';
import {
  ALERT_PRAYERS,
  eidOn,
  iqamaAt,
  isFriday,
  type Iqama,
  eidPrayerAt,
  ishraqAt,
  parseAlertPrayers,
  tahajjudAt,
  prayerDay,
  type PrayerConfig,
  type PrayerName,
} from './prayer';

/**
 * What each prayer does when its time comes — planned here, rung by the native
 * module (`modules/taahud-alarm`).
 *
 * Asked for on 2026-10-16: an alarm to wake for Fajr "and all prayers", with
 * Snooze, a sum to stop it and an "Are you up?" check as three switches in any
 * combination; and the adhan to play through silent and Do Not Disturb, for
 * all five. Ishraq and the Eid prayer have no adhan, so they never ring it:
 * a soft tone, or the alarm with that tone.
 *
 * Reworked the same evening, because the first cut read as two different
 * things: "when i set alarm its also adhan — should be Adhan, and Adhan +
 * Snooze, and in snooze there is option all". So an alarm is named for what it
 * is, the adhan with a way to snooze it, and its three switches belong to the
 * prayer they are under rather than to every alarm at once — Fajr can ask for
 * a sum while Isha only snoozes. He also asked for the phone to vibrate hard
 * enough to wake, and for a volume.
 *
 * Settings, one short row each:
 *   prayer_alert_mode   fajr=alarm,dhuhr=adhan,…,ishraq=off,eid=off
 *   alarm_opts          fajr=snooze+sum+check,isha=snooze   (per prayer)
 *   alarm_snooze / alarm_sum / alarm_check   on | off — the old global switches,
 *                       now only the default for a prayer with no row above
 *   adhan_silent / alarm_vibrate   on | off (on by default)
 *   alarm_volume        '' (the phone's own alarm volume) | 50 | 75 | 100
 */
export const PRAYER_MODE_KEY = 'prayer_alert_mode';
export const ALARM_SNOOZE_KEY = 'alarm_snooze';
export const ALARM_SUM_KEY = 'alarm_sum';
export const ALARM_CHECK_KEY = 'alarm_check';
export const ADHAN_SILENT_KEY = 'adhan_silent';
export const ALARM_OPTS_KEY = 'alarm_opts';
export const ALARM_VIBRATE_KEY = 'alarm_vibrate';
export const ALARM_VOLUME_KEY = 'alarm_volume';
/** The volumes offered; null is "leave the phone's alarm volume as it is". */
export const VOLUME_CHOICES = [null, 50, 75, 100] as const;

export type AlertKey = PrayerName | 'ishraq' | 'eid' | 'tahajjud';
export type AlertMode = 'off' | 'adhan' | 'remind' | 'alarm';
// In the order of the day, Tahajjud first (his ask, 2026-11-23).
export const MODE_KEYS: AlertKey[] = ['tahajjud', 'fajr', 'ishraq', 'dhuhr', 'asr', 'maghrib', 'isha', 'eid'];
/** The five take the adhan; Tahajjud, Ishraq and Eid have none, and take a reminder in its place. */
export const MODES_FOR: Record<AlertKey, AlertMode[]> = {
  fajr: ['off', 'adhan', 'alarm'],
  sunrise: ['off'],
  dhuhr: ['off', 'adhan', 'alarm'],
  asr: ['off', 'adhan', 'alarm'],
  maghrib: ['off', 'adhan', 'alarm'],
  isha: ['off', 'adhan', 'alarm'],
  ishraq: ['off', 'remind', 'alarm'],
  eid: ['off', 'remind', 'alarm'],
  // The adhan for Tahajjud too, at his ask (2026-11-23).
  tahajjud: ['off', 'remind', 'adhan', 'alarm'],
};
/** The alerts with no adhan of their own: they ring the app's soft tone. */
export const NO_ADHAN: readonly AlertKey[] = ['ishraq', 'eid'];

export type Modes = Record<AlertKey, AlertMode>;

/**
 * The saved modes; for an install from before them, the old chips' choice:
 * the prayers that rang the adhan still do, the rest are off.
 */
export function parseModes(value: string | undefined, oldWhich: string | undefined): Modes {
  const which = parseAlertPrayers(oldWhich);
  const out = {} as Modes;
  for (const k of MODE_KEYS) out[k] = which.includes(k as PrayerName) ? 'adhan' : 'off';
  out.sunrise = 'off';
  for (const pair of (value ?? '').split(',')) {
    const [k, m] = pair.split('=') as [AlertKey, AlertMode];
    if (MODES_FOR[k]?.includes(m)) out[k] = m;
  }
  return out;
}

export function serializeModes(modes: Modes): string {
  return MODE_KEYS.map((k) => `${k}=${modes[k]}`).join(',');
}

/** What one prayer's alarm asks of you before it lets go. */
export type WakeOptions = { snooze: boolean; sum: boolean; check: boolean };
const WAKE_KEYS = ['snooze', 'sum', 'check'] as const;

/** How every adhan and alarm sounds — one setting for all of them. */
export type AlarmOptions = { throughSilent: boolean; vibrate: boolean; volume: number | null };

export function parseAlarmOptions(get: (key: string) => string | undefined): AlarmOptions {
  const volume = Number(get(ALARM_VOLUME_KEY));
  return {
    throughSilent: get(ADHAN_SILENT_KEY) !== 'off',
    vibrate: get(ALARM_VIBRATE_KEY) !== 'off',
    volume: VOLUME_CHOICES.includes(volume as 50) ? volume : null,
  };
}

/**
 * Each prayer's wake options. A prayer with no row of its own takes the old
 * global switches, so an install from before this keeps what it chose.
 */
export function parseWakeOptions(get: (key: string) => string | undefined): Record<AlertKey, WakeOptions> {
  const fallback: WakeOptions = {
    snooze: get(ALARM_SNOOZE_KEY) !== 'off',
    sum: get(ALARM_SUM_KEY) !== 'off',
    check: get(ALARM_CHECK_KEY) !== 'off',
  };
  const out = {} as Record<AlertKey, WakeOptions>;
  for (const k of [...MODE_KEYS, 'sunrise' as const]) out[k] = { ...fallback };
  for (const pair of (get(ALARM_OPTS_KEY) ?? '').split(',')) {
    const [k, list] = pair.split('=') as [AlertKey, string | undefined];
    if (!out[k] || list === undefined) continue;
    const on = new Set(list.split('+'));
    out[k] = { snooze: on.has('snooze'), sum: on.has('sum'), check: on.has('check') };
  }
  return out;
}

export function serializeWakeOptions(opts: Record<AlertKey, WakeOptions>): string {
  return MODE_KEYS.map((k) => `${k}=${WAKE_KEYS.filter((w) => opts[k][w]).join('+')}`).join(',');
}

/** The words an alarm needs, in the app's language — the native side has none. */
export type AlarmWords = {
  title: (key: AlertKey) => string;
  body: (key: AlertKey) => string;
  /** Said under the clock: for Fajr, «الصلاة خير من النوم». */
  line: (key: AlertKey) => string;
  /**
   * The waking-up du'a, shown once a wake alarm is stopped (his ask, 2026-12-06): duaTitle,
   * duaAr, duaMeaning, duaSrc. Empty for a prayer you are not woken for.
   */
  dua: (key: AlertKey) => Record<string, string>;
  fixed: Record<
    | 'stop'
    | 'stopSum'
    | 'snooze'
    | 'noSnooze'
    | 'wrong'
    | 'sumHint'
    | 'check'
    | 'checkHint'
    | 'up'
    | 'duaDone'
    | 'close'
    | 'channelPrayer'
    | 'channelWake',
    string
  >;
};

export type AlarmEntry = {
  id: string;
  at: number;
  kind: 'adhan' | 'alarm' | 'soft';
  sound: string;
  title: string;
  body: string;
  url: string;
  snooze: boolean;
  sum: boolean;
  check: boolean;
  throughSilent: boolean;
  /** Vibrate hard, for as long as it rings. */
  vibrate: boolean;
  /** Alarm-stream volume while it rings, in percent; null leaves the phone's. */
  volume: number | null;
  words: Record<string, string>;
};

export const PRAYER_ALARM_DAYS = 7;

/** Every alarm for the next `days` days, from now on, soonest first. */
export function planPrayerAlarms(input: {
  config: PrayerConfig;
  today: DayStr;
  now: Date;
  modes: Modes;
  options: AlarmOptions;
  wake: Record<AlertKey, WakeOptions>;
  ishraqMinutes: number;
  hijriOffset: number;
  eidTime: string | undefined;
  /** The user's Tahajjud time (HH:MM), or undefined for the last third. */
  tahajjudTime?: string;
  words: AlarmWords;
  days?: number;
}): AlarmEntry[] {
  const { config, today, now, modes, options, wake, words } = input;
  const out: AlarmEntry[] = [];
  for (let i = 0; i < (input.days ?? PRAYER_ALARM_DAYS); i++) {
    const day = addDays(today, i);
    const times = prayerDay(config, day);
    const at: Partial<Record<AlertKey, Date>> = {};
    for (const p of ALERT_PRAYERS) at[p] = times[p];
    at.ishraq = ishraqAt(times, input.ishraqMinutes);
    // Tonight's last third, which falls after midnight — filed under the day
    // whose evening it begins.
    at.tahajjud = tahajjudAt(times, prayerDay(config, addDays(day, 1)), input.tahajjudTime);
    if (eidOn(day, input.hijriOffset)) at.eid = eidPrayerAt(day, times, input.eidTime, input.ishraqMinutes);

    for (const key of MODE_KEYS) {
      const mode = modes[key];
      const when = at[key];
      if (mode === 'off' || !when || when.getTime() <= now.getTime()) continue;
      const kind: AlarmEntry['kind'] = mode === 'alarm' ? 'alarm' : mode === 'adhan' ? 'adhan' : 'soft';
      // A reminder is the soft tone; Ishraq and Eid have no adhan even as an alarm.
      const adhan = mode !== 'remind' && !NO_ADHAN.includes(key);
      out.push({
        id: `pa:${key}@${day}`,
        at: when.getTime(),
        kind,
        sound: adhan ? 'adhan' : 'taahud_chime',
        title: words.title(key),
        body: words.body(key),
        url: `${APP_SCHEME}://prayer`,
        ...options,
        ...wake[key],
        words: { ...words.fixed, line: kind === 'alarm' ? words.line(key) : '', ...(kind === 'alarm' ? words.dua(key) : {}) },
      });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * The iqama, called at each chosen iqama time. First a chime five minutes
 * before (2026-11-23); since 2026-11-24 the recorded iqama ("like adhan… qad
 * qamatis salah") at the iqama minute itself ("at iqama time it rings").
 */
export function planIqamaReminders(input: {
  config: PrayerConfig;
  today: DayStr;
  now: Date;
  iqama: Iqama;
  jumuah: string | undefined;
  remind: readonly PrayerName[];
  /** Prayers whose adhan or alarm rings: their reminder is dropped when it would ring with or before it. */
  adhanRings?: readonly PrayerName[];
  options: AlarmOptions;
  /** "Dhuhr iqama" — `jumuah` on a Friday's Dhuhr. */
  title: (prayer: PrayerName, jumuah: boolean) => string;
  body: (at: Date, jumuah: boolean) => string;
  /** Stop and the channel name, which the native notification needs. */
  fixed: AlarmWords['fixed'];
  days?: number;
}): AlarmEntry[] {
  const out: AlarmEntry[] = [];
  for (let i = 0; i < (input.days ?? PRAYER_ALARM_DAYS); i++) {
    const day = addDays(input.today, i);
    const times = prayerDay(input.config, day);
    for (const p of input.remind) {
      const at = iqamaAt(day, times, p, input.iqama, input.jumuah);
      const ring = at.getTime();
      if (ring <= input.now.getTime()) continue;
      // An iqama on the adhan's own minute (0 minutes after) would ring with
      // it — they rang together once (his report, 2026-11-23). When the adhan
      // rings anyway, it stands in.
      if (input.adhanRings?.includes(p) && ring <= times[p].getTime()) continue;
      const jumuah = p === 'dhuhr' && isFriday(day);
      out.push({
        id: `iq:${p}@${day}`,
        at: ring,
        kind: 'soft',
        // The recorded iqama (scripts/build-iqama.py, his ask 2026-11-24); a
        // build without it plays the chime instead (AlarmService.startSound).
        sound: 'iqama',
        title: input.title(p, jumuah),
        body: input.body(at, jumuah),
        url: `${APP_SCHEME}://prayer`,
        ...input.options,
        snooze: false,
        sum: false,
        check: false,
        words: { ...input.fixed, line: '' },
      });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
