import { translate, type Key } from '@/lib/i18n';
import {
  FEATURE_DEFAULTS,
  FEATURE_KEYS,
  featureSettingKey,
  featuresFromSettings,
  parseFeatureValue,
  type FeatureKey,
} from '../featurePrefs';

describe('parseFeatureValue', () => {
  it('accepts exactly the two values it writes', () => {
    expect(parseFeatureValue('on')).toBe(true);
    expect(parseFeatureValue('off')).toBe(false);
  });

  /**
   * The important half. A feature is a promise about what the app does, and a
   * settings row from an older build, a hand-edited backup or a future version
   * must not be able to change that promise in either direction — the default
   * stands, and `undefined` is how this says so.
   */
  it('leaves the default standing for anything else', () => {
    for (const value of [undefined, '', 'true', 'false', '1', '0', 'ON', 'yes']) {
      expect(parseFeatureValue(value)).toBeUndefined();
    }
  });
});

describe('featuresFromSettings', () => {
  it('reads only the rows it recognises', () => {
    const settings = new Map([
      [featureSettingKey('strength'), 'off'],
      [featureSettingKey('rating'), 'on'],
      ['theme', 'dark'],
      ['feature_nonsense', 'on'],
    ]);
    expect(featuresFromSettings(settings)).toEqual({ strength: false, rating: true });
  });

  it('is empty for a phone that has never been to the Extras screen', () => {
    expect(featuresFromSettings(new Map())).toEqual({});
  });

  it('round-trips every feature', () => {
    const all = new Map(FEATURE_KEYS.map((f) => [featureSettingKey(f), 'off'] as const));
    const parsed = featuresFromSettings(all);
    for (const f of FEATURE_KEYS) expect(parsed[f]).toBe(false);
  });
});

describe('the feature list', () => {
  it('gives every feature a default', () => {
    for (const f of FEATURE_KEYS) expect(typeof FEATURE_DEFAULTS[f]).toBe('boolean');
    expect(Object.keys(FEATURE_DEFAULTS).sort()).toEqual([...FEATURE_KEYS].sort());
  });

  it('prefixes its settings keys, so nothing else can collide with them', () => {
    const keys = FEATURE_KEYS.map(featureSettingKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k.startsWith('feature_')).toBe(true);
  });

  /**
   * The two that start off are the two that act without being asked: `rating`
   * puts a question in front of you every time a page records, and `hideKey`
   * removes part of the printed page. Pinned here because "on by default" is a
   * decision about somebody else's mushaf, and it should not drift.
   */
  it('starts the two intrusive ones off and the rest on', () => {
    const off = FEATURE_KEYS.filter((f) => !FEATURE_DEFAULTS[f]);
    expect(off.sort()).toEqual(['hideKey', 'rating']);
  });

  /** Every switch has a name and an explanation, in all three languages. */
  it('is fully described in the catalogue', () => {
    const parts: Record<FeatureKey, [Key, Key]> = {
      strength: ['features.strength', 'features.strengthHint'],
      rating: ['features.rating', 'features.ratingHint'],
      mistakes: ['features.mistakes', 'features.mistakesHint'],
      tasmee: ['features.tasmee', 'features.tasmeeHint'],
      ayahJump: ['features.ayahJump', 'features.ayahJumpHint'],
      hideKey: ['features.hideKey', 'features.hideKeyHint'],
      tajweed: ['features.tajweed', 'features.tajweedHint'],
      autoBackup: ['features.autoBackup', 'features.autoBackupHint'],
      summary: ['features.summary', 'features.summaryHint'],
      timing: ['features.timing', 'features.timingHint'],
      dua: ['features.dua', 'features.duaHint'],
      translation: ['features.translation', 'features.translationHint'],
      prayer: ['features.prayer', 'features.prayerHint'],
    };
    expect(Object.keys(parts).sort()).toEqual([...FEATURE_KEYS].sort());
    for (const lang of ['en', 'ar', 'ur'] as const) {
      for (const f of FEATURE_KEYS) {
        for (const key of parts[f]) {
          expect(translate(lang, key).length).toBeGreaterThan(0);
        }
      }
    }
  });
});
