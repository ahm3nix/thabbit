import { type Key } from '@/lib/i18n';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { create } from 'zustand';

/**
 * The optional features, and the switch that turns each one off.
 *
 * Everything in here is something the app does *in addition* to recording what
 * you read. None of it is load-bearing: switch the lot off and Ta'ahud is the
 * app it was before, page for page. That is the contract this file exists to
 * keep, and it is why every feature is named by what it does rather than by the
 * screen it happens to live on — a switch called "Tracking extras" tells nobody
 * what stops happening when they flip it.
 *
 * **Held in zustand, recorded in the settings table.** The same arrangement as
 * `themePrefs` and `langPrefs`, and for the same reason spelled out there: a
 * live query over `settings` answers `[]` both before it has run and for a row
 * that is genuinely absent, and reading the first as the second would flash
 * every default on screen for a frame before the user's own answer arrived. The
 * store answers immediately with the defaults; `hydrate` replaces them once
 * there is a database to read.
 *
 * **Nothing here touches SQLite**, also exactly as `themePrefs` does not: the
 * settings write belongs to the screen that owns the switch. A `putSetting`
 * import would drag `expo-sqlite` into this module, and `expo-sqlite` has no
 * Node build — so this file, and every test of it, would stop running outside a
 * device.
 *
 * @see src/lib/i18n.ts for what each one is called on the Features screen.
 */
export type FeatureKey =
  /** Paint the wall by how well a page is holding, and list the weak ones. */
  | 'strength'
  /** Ask how a page went once it has recorded itself. */
  | 'rating'
  /** A button that marks a slip, and the pages those slips gather on. */
  | 'mistakes'
  /** Cover the page and reveal it a line at a time. */
  | 'tasmee'
  /** An "ayah" tab in the index: pick a surah, key in a number, go there. */
  | 'ayahJump'
  /** Crop the tajwid colour key off the bottom of every page. */
  | 'hideKey'
  /** Colour the drawn page by tajweed rule. Public build only: the scans come coloured. */
  | 'tajweed'
  /** Keep a dated copy of everything, made by the app rather than by hand. */
  | 'autoBackup'
  /** Put the month's reading into a message you can send someone. */
  | 'summary'
  /** Note how long each page actually took, and say so. */
  | 'timing'
  /** The Du'a tab: the ruqyah routines, their card on Today and their reminders. */
  | 'dua'
  /** The reader's translation panel, translation on the Du'a tab, and tafsir. */
  | 'translation'
  /** Prayer times from the phone's location, on Today, with optional adhan alerts. */
  | 'prayer';

export const FEATURE_KEYS: FeatureKey[] = [
  'strength',
  'rating',
  'mistakes',
  'tasmee',
  'ayahJump',
  'hideKey',
  'tajweed',
  'autoBackup',
  'summary',
  'timing',
  'dua',
  'translation',
  'prayer',
];

/**
 * What each one does before anybody has been asked.
 *
 * The split is between features that **wait to be used** and features that
 * **act on their own**. Showing an extra tab in the index, offering a button in
 * the reader, colouring a grid that was already there — none of those can
 * surprise anybody, so they start on and are found by the people who want them.
 *
 * The two that start **off** are the two that change what the app does without
 * being asked: `rating` puts a question in front of you every time a page
 * records, and `hideKey` silently removes part of the printed page. Both are
 * good; neither is something to discover having happened.
 *
 * `mistakes` starts on because its button is inert until pressed, and
 * `autoBackup` because a backup nobody asked for is the one kind of surprise
 * that has never hurt anyone. `timing` is the quietest of the lot — it writes a
 * number to a column and shows one figure — but it still gets a switch, because
 * "the app is noting how long I sit with a page" is a thing somebody may simply
 * not want noted.
 */
export const FEATURE_DEFAULTS: Record<FeatureKey, boolean> = {
  strength: true,
  rating: false,
  mistakes: true,
  tasmee: true,
  ayahJump: true,
  hideKey: false,
  // His ask, 2026-12-26: the public page coloured as the personal one is.
  tajweed: true,
  autoBackup: true,
  summary: true,
  timing: true,
  // Both wait to be used: a tab you can leave closed, and a button in the
  // reader. Neither acts on its own — the ruqyah reminders start off, one by
  // one, until somebody switches one on.
  dua: true,
  translation: true,
  // A card that asks before it locates anything; the alerts start off.
  prayer: true,
};

/**
 * The switches in three groups (his ask, 2026-11-23: "I use everything, so it
 * does not feel like extras"). Automatic copies are not here: they are always
 * on, and the Backup screen says so. A drawn page has no colour key to hide and a
 * scan has no colours to switch, so each build shows its own one of those two.
 */
export const FEATURE_GROUPS: { title: Key; keys: FeatureKey[] }[] = [
  { title: 'features.groupReading', keys: ['ayahJump', IS_PUBLIC_EDITION ? 'tajweed' : 'hideKey', 'tasmee', 'translation'] },
  { title: 'features.groupMemory', keys: ['strength', 'rating', 'mistakes', 'timing', 'summary'] },
  { title: 'features.groupDaily', keys: ['prayer', 'dua'] },
];
/** Every key the screen shows, for the count on Settings. */
export const SHOWN_FEATURES: FeatureKey[] = FEATURE_GROUPS.flatMap((g) => g.keys);

/** Settings-table key for one feature. Prefixed so nothing else can collide. */
export function featureSettingKey(feature: FeatureKey): string {
  return `feature_${feature}`;
}

type FeaturePrefs = {
  features: Record<FeatureKey, boolean>;
  /** The live copy only. The screen that flips it writes the settings row. */
  setFeature: (feature: FeatureKey, on: boolean) => void;
  hydrate: (saved: Partial<Record<FeatureKey, boolean>>) => void;
};

export const useFeaturePrefs = create<FeaturePrefs>((set) => ({
  features: { ...FEATURE_DEFAULTS },
  setFeature: (feature, on) =>
    set((s) => ({ features: { ...s.features, [feature]: on } })),
  // Automatic copies are always on since 2026-11-23 (his ask): switching off
  // backups by mistake helps nobody, so an old "off" row is not honoured.
  hydrate: (saved) => set((s) => ({ features: { ...s.features, ...saved, autoBackup: true } })),
}));

/**
 * Whether one feature is on. A narrow selector, so turning the wall's colours
 * off does not re-render the reader.
 */
export function useFeature(feature: FeatureKey): boolean {
  return useFeaturePrefs((s) => s.features[feature]);
}

/**
 * A saved value, read strictly.
 *
 * Anything that is not exactly `'on'` or `'off'` — an older build's value, a
 * hand-edited backup, a row from a future version — leaves the default
 * standing. A feature is a promise about what the app does; a typo in a settings
 * row must not be able to silently change that promise either way.
 */
export function parseFeatureValue(value: string | undefined): boolean | undefined {
  if (value === 'on') return true;
  if (value === 'off') return false;
  return undefined;
}

/** Every saved answer out of a settings map, ready for `hydrate`. */
export function featuresFromSettings(
  settings: ReadonlyMap<string, string>,
): Partial<Record<FeatureKey, boolean>> {
  const out: Partial<Record<FeatureKey, boolean>> = {};
  for (const feature of FEATURE_KEYS) {
    const parsed = parseFeatureValue(settings.get(featureSettingKey(feature)));
    if (parsed !== undefined) out[feature] = parsed;
  }
  return out;
}

/** The value a settings row takes for a switch. The inverse of `parseFeatureValue`. */
export function featureSettingValue(on: boolean): string {
  return on ? 'on' : 'off';
}
