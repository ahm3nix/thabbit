import { AFTER_RING_MS } from '@/lib/reminderPlan';
import { alarmsAvailable, setAlarmSchedule } from '../../modules/taahud-alarm';

import { DAILY_SECTIONS, meaningOf } from '@/lib/dailyDuas';
import { HIJRI_OFFSET_KEY, parseHijriOffset } from '@/lib/hijri';
import { localeTag, translate, type Key, type Lang } from '@/lib/i18n';
import {
  ALERT_PRAYERS,
  formatPrayerTime,
  parseIqama,
  parseIqamaRemind,
  PRAYER_IQAMA_KEY,
  PRAYER_IQAMA_REMIND_KEY,
  PRAYER_JUMUAH_TIME_KEY,
  parseIshraqMinutes,
  PRAYER_ALERT_KEY,
  PRAYER_ALERT_WHICH_KEY,
  PRAYER_EID_TIME_KEY,
  PRAYER_ISHRAQ_KEY,
  PRAYER_TAHAJJUD_TIME_KEY,
} from '@/lib/prayer';
import {
  planIqamaReminders,
  parseAlarmOptions,
  parseWakeOptions,
  parseModes,
  planPrayerAlarms,
  PRAYER_MODE_KEY,
  type AlarmWords,
  type AlertKey,
} from '@/lib/prayerAlarms';
import { today } from '@/state/devClock';
import { useFeaturePrefs } from '@/state/featurePrefs';
import { useLangPrefs } from '@/state/langPrefs';

import { prayerConfigFrom } from './prayer';
import { getAllSettings } from './settings';

/** The Fajr adhan's own words, said under the clock on the Fajr alarm. Arabic in every language. */
const FAJR_LINE = 'الصلاة خير من النوم';

/** You are woken for these; the others ring while you are already up. */
const WAKE_PRAYERS: AlertKey[] = ['fajr', 'tahajjud'];

/** The daily du'as' "Waking up" (Bukhari 6312), the same text the Library shows. */
function wakeDua(l: Lang): Record<string, string> {
  const d = DAILY_SECTIONS.flatMap((s) => s.items).find((i) => i.id === 'wake');
  if (!d) return {};
  return {
    duaTitle: l === 'ar' ? d.t.ar : l === 'ur' ? d.t.ur : d.t.en,
    duaAr: d.ar,
    duaMeaning: meaningOf(d, l)?.text ?? '',
    duaSrc: d.src,
  };
}

function lang(): Lang {
  const { pref, system } = useLangPrefs.getState();
  return pref === 'system' ? system : pref;
}

/** The words for the native side, in the language the app is in now. */
export function alarmWords(): AlarmWords {
  const l = lang();
  const tr = (key: Key, vars?: Record<string, string | number>) => translate(l, key, vars);
  const name = (k: AlertKey) =>
    k === 'eid' ? tr('alarm.eidName') : tr(`prayer.${k}` as Key);
  return {
    title: (k) => (k === 'eid' || k === 'ishraq' || k === 'tahajjud' ? name(k) : tr('prayer.alertTitle', { name: name(k) })),
    body: (k) =>
      k === 'ishraq'
        ? tr('alarm.ishraqBody')
        : k === 'eid'
          ? tr('alarm.eidBody')
          : k === 'tahajjud'
            ? tr('alarm.tahajjudBody')
            : tr('prayer.alertBody', { name: name(k) }),
    line: (k) => (k === 'fajr' ? FAJR_LINE : ''),
    dua: (k) => (WAKE_PRAYERS.includes(k) ? wakeDua(l) : {}),
    fixed: {
      stop: tr('alarm.stop'),
      stopSum: tr('alarm.stopSum'),
      snooze: tr('alarm.snooze'),
      noSnooze: tr('alarm.noSnooze'),
      wrong: tr('alarm.wrong'),
      sumHint: tr('alarm.sumHint'),
      check: tr('alarm.check'),
      checkHint: tr('alarm.checkHint'),
      up: tr('alarm.up'),
      duaDone: tr('alarm.duaDone'),
      close: tr('card.close'),
      channelPrayer: tr('reminder.channelAdhan'),
      channelWake: tr('alarm.channelWake'),
    },
  };
}

/**
 * Hands the next week of prayer alarms to the native module — the adhan, the
 * full alarms, Ishraq and Eid. Returns false where the module is not built in
 * (jest, an old build), and the caller then keeps the adhan on
 * expo-notifications as before. Otherwise the times they sound, with those of the
 * last few minutes, so that a reminder moved off one is not lost meanwhile.
 */
export async function syncPrayerAlarms(): Promise<number[] | false> {
  if (!alarmsAvailable) return false;
  const now = Date.now();
  const since = new Date(now - 2 * AFTER_RING_MS);
  const s = await getAllSettings();
  const get = (k: string) => s.get(k);
  const config = prayerConfigFrom(get);
  const on = useFeaturePrefs.getState().features.prayer && get(PRAYER_ALERT_KEY) === 'on';
  if (!on || !config) {
    await setAlarmSchedule([]);
    return [];
  }
  const entries = planPrayerAlarms({
    config,
    today: today(),
    now: since,
    modes: parseModes(get(PRAYER_MODE_KEY), get(PRAYER_ALERT_WHICH_KEY)),
    options: parseAlarmOptions(get),
    wake: parseWakeOptions(get),
    ishraqMinutes: parseIshraqMinutes(get(PRAYER_ISHRAQ_KEY)),
    hijriOffset: parseHijriOffset(get(HIJRI_OFFSET_KEY)),
    eidTime: get(PRAYER_EID_TIME_KEY),
    tahajjudTime: get(PRAYER_TAHAJJUD_TIME_KEY),
    words: alarmWords(),
  });
  const l = lang();
  const tr = (key: Key, vars?: Record<string, string | number>) => translate(l, key, vars);
  const iqama = planIqamaReminders({
    config,
    today: today(),
    now: since,
    iqama: parseIqama(get(PRAYER_IQAMA_KEY)),
    jumuah: get(PRAYER_JUMUAH_TIME_KEY),
    remind: parseIqamaRemind(get(PRAYER_IQAMA_REMIND_KEY)),
    adhanRings: (() => {
      const modes = parseModes(get(PRAYER_MODE_KEY), get(PRAYER_ALERT_WHICH_KEY));
      return ALERT_PRAYERS.filter((p) => modes[p] !== 'off');
    })(),
    options: parseAlarmOptions(get),
    title: (p, jumuah) => tr('iqama.remindTitle', { name: jumuah ? tr('prayer.jumuah') : tr(`prayer.${p}` as Key) }),
    body: (at) => tr('iqama.remindBody', { time: formatPrayerTime(at, localeTag(l)) }),
    fixed: alarmWords().fixed,
  });
  const all = [...entries, ...iqama].sort((a, b) => a.at - b.at);
  await setAlarmSchedule(all.filter((e) => e.at > now));
  return all.map((e) => e.at);
}
