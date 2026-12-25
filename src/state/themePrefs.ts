import { create } from 'zustand';

/**
 * Light or dark, or whatever the phone is doing.
 *
 * Unlike the other stores in here this one *is* persisted — a theme is a
 * standing preference, not where you happen to be in a session — but it is held
 * in zustand rather than read from SQLite at the point of use, because
 * `useTheme` runs in `Boot` and `_layout` before migrations have finished. The
 * store answers `DEFAULT_THEME` until `hydrateTheme` is called with the saved
 * value. The settings table is the record; this is the live copy.
 *
 * **Dark until chosen otherwise**, since 2026-10-03 ("make default dark mode in
 * app"). It used to follow the phone. Light and System are still in Settings →
 * Theme; this only decides what an app nobody has set opens in.
 */
export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_MODES: ThemeMode[] = ['system', 'light', 'dark'];

export const DEFAULT_THEME: ThemeMode = 'dark';

/**
 * The names live in `src/lib/i18n.ts` under `theme.system` / `theme.light` /
 * `theme.dark`, not here. A second copy in English was exactly the kind of thing
 * that goes on being shown in English after the app learns another language.
 */

type ThemePrefs = {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  /** The reader drawn dark while the app is light: the moon in its top bar (2026-12-24). */
  readerDark: boolean;
  setReaderDark: (on: boolean) => void;
};

export const useThemePrefs = create<ThemePrefs>((set) => ({
  mode: DEFAULT_THEME,
  setMode: (mode) => set({ mode }),
  readerDark: false,
  setReaderDark: (readerDark) => set({ readerDark }),
}));

/** Narrow selector, so a colour scheme change doesn't re-render on unrelated state. */
export const useThemeMode = (): ThemeMode => useThemePrefs((s) => s.mode);

/**
 * Applies the saved value once the database is readable.
 *
 * Nothing saved, or anything unrecognised — an older build's value, a
 * hand-edited backup — falls back to the default.
 */
export function hydrateTheme(saved: string | undefined) {
  useThemePrefs.getState().setMode(parseThemeMode(saved));
}

export const useReaderDark = (): boolean => useThemePrefs((s) => s.readerDark);

/** The reader's own dark switch, saved as '1' or '0'. */
export function hydrateReaderDark(saved: string | undefined) {
  useThemePrefs.getState().setReaderDark(saved === '1');
}

export function parseThemeMode(value: string | undefined): ThemeMode {
  return THEME_MODES.includes(value as ThemeMode) ? (value as ThemeMode) : DEFAULT_THEME;
}

/**
 * Whether to draw dark, resolving `system` against the phone.
 *
 * Pure and separate from `useTheme` so jest can exercise it — `useColorScheme`
 * needs a React renderer, this needs nothing. `system` is typed loosely because
 * React Native's `ColorSchemeName` includes `'unspecified'`, and every value
 * that is not exactly `'dark'` means the same thing here: draw light.
 */
export function prefersDark(mode: ThemeMode, system: string | null | undefined): boolean {
  if (mode === 'system') return system === 'dark';
  return mode === 'dark';
}

/** As {@link prefersDark}, for one section: the reader may be dark on its own. */
export function sectionDark(appDark: boolean, section: string, readerDark: boolean): boolean {
  return appDark || (section === 'read' && readerDark);
}
