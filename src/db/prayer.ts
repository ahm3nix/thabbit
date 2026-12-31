import { buildCityIndex, nearestCity, type CityIndex } from '@/lib/citySearch';
import {
  coarsePlace,
  PRAYER_ALERT_KEY,
  PRAYER_ALERT_WHICH_KEY,
  PRAYER_LOC_KEY,
  PRAYER_MADHAB_KEY,
  PRAYER_METHOD_KEY,
  parseAlertPrayers,
  parseMadhab,
  parseMethod,
  parsePlace,
  serializePlace,
  type PrayerConfig,
  type PrayerName,
  type PrayerPlace,
} from '@/lib/prayer';

import { useFeaturePrefs } from '@/state/featurePrefs';

import { getSetting, putSetting } from './settings';

export type LocateResult = 'ok' | 'denied' | 'off' | 'failed';

/** A promise that gives up: the fused provider can sit on a request for minutes. */
function within<T>(ms: number, p: Promise<T>): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

/**
 * Takes the phone's position once and keeps it.
 *
 * Coarse only — the app never asks for precise location, and a prayer time
 * cannot tell two points a kilometre apart. It tries the cheap answers first
 * and gives each a deadline: a recent last fix, a balanced (Wi-Fi/cell) fix,
 * a high-accuracy one that wakes the GPS, and last of all any fix the phone
 * has ever had, however old — a town does not move. The first build asked for
 * one balanced fix with no deadline and nothing behind it, and on a real phone
 * with GPS on it came back empty (2026-09-28; the reason was not seen, there
 * was no adb). The place name is Android's own reverse geocoder and only labels
 * the card; if it fails, the times are still right.
 */
export async function locateForPrayer(): Promise<LocateResult> {
  try {
    // At the point of use, so the reminder sync that imports this file does
    // not load the location module on every launch.
    const Location = await import('expo-location');
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return 'denied';
    if (!(await Location.hasServicesEnabledAsync().catch(() => true))) return 'off';
    const attempt = async (get: () => Promise<Awaited<ReturnType<typeof Location.getCurrentPositionAsync>> | null>, ms: number) => {
      try {
        return await within(ms, get());
      } catch {
        return null;
      }
    };
    const fix =
      (await attempt(() => Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 }), 5_000)) ??
      (await attempt(() => Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 15_000)) ??
      (await attempt(() => Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 25_000)) ??
      (await attempt(() => Location.getLastKnownPositionAsync(), 5_000));
    if (!fix) return 'failed';
    const { latitude: lat, longitude: lng } = fix.coords;
    let place = '';
    let country = '';
    try {
      const [addr] = (await within(8_000, Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }))) ?? [];
      place = addr?.city ?? addr?.subregion ?? addr?.region ?? '';
      country = addr?.isoCountryCode ?? '';
    } catch {
      // A name is a nicety; the coordinates are the answer.
    }
    if (!place || !country) {
      // Offline, the geocoder has nothing; the nearest listed town has a name.
      const near = nearestCity(await cityIndex(), lat, lng);
      if (near) {
        place ||= near.name;
        country ||= near.country;
      }
    }
    // The caller re-syncs reminders: this module is imported by that sync.
    await putSetting(PRAYER_LOC_KEY, serializePlace({ lat, lng, place, country }));
    return 'ok';
  } catch {
    return 'failed';
  }
}

let index: Promise<CityIndex> | null = null;

/** The town list, split the first time it is wanted and kept. */
export function cityIndex(): Promise<CityIndex> {
  index ??= import('@/geo/gen/cities').then((m) =>
    buildCityIndex({ cities: m.CITIES, aliases: m.ALIASES, regions: m.REGIONS, countries: m.COUNTRIES }),
  );
  return index;
}

/** A town chosen by hand, or coordinates typed in; kept exactly as a GPS fix is. */
export async function setPrayerPlace(place: PrayerPlace): Promise<void> {
  await putSetting(PRAYER_LOC_KEY, serializePlace(place));
}

/** Rounds a place saved before 2026-12-31, when it was kept to about eleven metres. */
export async function coarsenSavedPlace(): Promise<void> {
  const saved = await getSetting(PRAYER_LOC_KEY);
  if (saved === undefined) return;
  const coarse = coarsePlace(saved);
  if (coarse !== saved) await putSetting(PRAYER_LOC_KEY, coarse);
}

/** The config as the settings map holds it, or null before a location is set. */
export function prayerConfigFrom(get: (key: string) => string | undefined): PrayerConfig | null {
  const place = parsePlace(get(PRAYER_LOC_KEY));
  if (!place) return null;
  return {
    place,
    method: parseMethod(get(PRAYER_METHOD_KEY), place.country),
    madhab: parseMadhab(get(PRAYER_MADHAB_KEY), place.country),
  };
}

/** For the reminder sync: the config, but only when alerts are switched on. */
export async function prayerAlertConfig(): Promise<PrayerConfig | null> {
  if (!useFeaturePrefs.getState().features.prayer) return null;
  if ((await getSetting(PRAYER_ALERT_KEY)) !== 'on') return null;
  const values = new Map<string, string | undefined>();
  for (const k of [PRAYER_LOC_KEY, PRAYER_METHOD_KEY, PRAYER_MADHAB_KEY]) values.set(k, await getSetting(k));
  return prayerConfigFrom((k) => values.get(k));
}

/** The prayers the adhan rings for, as saved. */
export async function prayerAlertWhich(): Promise<PrayerName[]> {
  return parseAlertPrayers(await getSetting(PRAYER_ALERT_WHICH_KEY));
}
