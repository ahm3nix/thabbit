import { useMemo } from 'react';
import { NativeModules, Platform } from 'react-native';
import { create } from 'zustand';

import {
  isRtl,
  localeTag,
  parseLangPref,
  resolveLang,
  translate,
  type Key,
  type Lang,
  type LangPref,
  type Vars,
} from '@/lib/i18n';

/**
 * Which language the interface is in.
 *
 * Held in zustand and persisted to the settings table, exactly like
 * `themePrefs` and for exactly the same reason: `Boot` and `_layout` draw before
 * migrations have finished, so the store has to be able to answer before there
 * is a database. It answers `system` until `hydrateLang` is called with the
 * saved value. The settings table is the record; this is the live copy.
 *
 * Deliberately **not** `I18nManager.forceRTL`. That flips every `flexDirection`
 * in the app at the native level and needs a full process restart to take
 * effect, and this app has one screen that is already hand-built right-to-left:
 * the reader holds page 604 at index 0 and lays a spread out with `row-reverse`,
 * so a second mirroring would turn the mushaf back into a left-to-right book.
 * What Arabic gets here is its own text direction and alignment, applied by the
 * shared text primitives; rows of buttons keep their order. The language screen
 * says so in as many words rather than leaving it to be noticed.
 */
type LangPrefs = {
  pref: LangPref;
  /** Resolved once at startup from the platform, so every read is cheap. */
  system: Lang;
  setPref: (pref: LangPref) => void;
};

/**
 * The phone's own language tag.
 *
 * Read from the native modules rather than `expo-localization`, which is not a
 * dependency here — one tag is not worth a package. Every branch is guarded:
 * this runs before anything else and a missing native module must degrade to
 * English rather than take the app down at boot.
 */
function systemLangTag(): string | undefined {
  try {
    if (Platform.OS === 'ios') {
      const settings = NativeModules.SettingsManager?.settings;
      const tag = settings?.AppleLocale ?? settings?.AppleLanguages?.[0];
      return typeof tag === 'string' ? tag : undefined;
    }
    const tag = NativeModules.I18nManager?.localeIdentifier;
    return typeof tag === 'string' ? tag : undefined;
  } catch {
    return undefined;
  }
}

export const useLangPrefs = create<LangPrefs>((set) => ({
  pref: 'system',
  system: resolveLang('system', systemLangTag()),
  setPref: (pref) => set({ pref }),
}));

/** Narrow selector, so a language change doesn't re-render on unrelated state. */
export function useLang(): Lang {
  return useLangPrefs((s) => (s.pref === 'system' ? s.system : s.pref));
}

/** What the phone itself is set to, for the "System" option's description. */
export function useSystemLang(): Lang {
  return useLangPrefs((s) => s.system);
}

/**
 * The translator, bound to the current language.
 *
 * Returned as a plain function so call sites read `t('today.streak')`. It is
 * rebuilt whenever the language changes, which is what re-renders every screen
 * holding it — the whole interface changes at once, with no reload.
 */
export function useT(): (key: Key, vars?: Vars) => string {
  const lang = useLang();
  // **Memoised on the language, and that is not an optimisation.** The reader
  // keeps `tr` in the dependency list of the effect that runs its fifteen-second
  // dwell timer, and that timer restarts from scratch whenever a dependency
  // changes. A translator rebuilt on every render would restart it on every
  // render — the page would never sit still long enough to record itself, and
  // auto-sync would simply stop working with nothing on screen to say why.
  return useMemo(() => (key: Key, vars?: Vars) => translate(lang, key, vars), [lang]);
}

/**
 * The pair the pure formatters in `src/lib/` want: a translator and a locale tag.
 *
 * They take both because the platform's date formatting has to follow the *app's*
 * language, not the phone's — those can differ, and one line of English weekday
 * inside an Arabic list is the tell.
 */
export function useWording(): { t: (key: Key, vars?: Vars) => string; locale: string } {
  const lang = useLang();
  // Stable across renders for the same reason as `useT`: the history screen
  // groups two hundred rows in a `useMemo` keyed on this, and a fresh object
  // every render would regroup the whole list every time.
  return useMemo(
    () => ({ t: (key: Key, vars?: Vars) => translate(lang, key, vars), locale: localeTag(lang) }),
    [lang],
  );
}

/**
 * Text direction for the current language, as styles to spread onto a `Text`.
 *
 * `writingDirection` gets the glyph and punctuation order right; `textAlign`
 * moves the block to the edge a reader's eye starts from. Both are needed —
 * direction alone leaves an Arabic paragraph ragged down the wrong side, and
 * alignment alone mangles any line that mixes a number into Arabic.
 */
export function useTextDir(): { writingDirection: 'rtl' | 'ltr'; textAlign: 'right' | 'left' } {
  const rtl = isRtl(useLang());
  // Stable too: this is spread into style arrays on almost every `Text` in the
  // app, and a new object each render defeats their memoisation wholesale.
  return useMemo(
    () =>
      rtl
        ? ({ writingDirection: 'rtl', textAlign: 'right' } as const)
        : ({ writingDirection: 'ltr', textAlign: 'left' } as const),
    [rtl],
  );
}

/** Applies the saved value once the database is readable. */
export function hydrateLang(saved: string | undefined) {
  useLangPrefs.getState().setPref(parseLangPref(saved));
}
