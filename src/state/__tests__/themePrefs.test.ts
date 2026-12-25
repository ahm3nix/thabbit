import { translate } from '@/lib/i18n';
import { parseThemeMode, prefersDark, sectionDark, THEME_MODES } from '../themePrefs';

describe('prefersDark', () => {
  it('follows the phone on system', () => {
    expect(prefersDark('system', 'dark')).toBe(true);
    expect(prefersDark('system', 'light')).toBe(false);
  });

  it('treats an unknown phone scheme as light, because that is what Android shows', () => {
    expect(prefersDark('system', null)).toBe(false);
    expect(prefersDark('system', undefined)).toBe(false);
  });

  it('ignores the phone once the user has chosen', () => {
    expect(prefersDark('dark', 'light')).toBe(true);
    expect(prefersDark('light', 'dark')).toBe(false);
  });
});

describe('parseThemeMode', () => {
  it('accepts every mode it offers', () => {
    for (const m of THEME_MODES) expect(parseThemeMode(m)).toBe(m);
  });

  // Nothing saved, a backup from another build, or a hand-edited settings row:
  // the app opens dark, as asked for on 2026-10-03.
  it('falls back to dark when nothing usable is saved', () => {
    expect(parseThemeMode(undefined)).toBe('dark');
    expect(parseThemeMode('')).toBe('dark');
    expect(parseThemeMode('sepia')).toBe('dark');
    expect(parseThemeMode('Dark')).toBe('dark');
  });
});

it('labels every mode, so the settings row can never render undefined', () => {
  // Named from the catalogue now, so this checks the three keys exist there.
  for (const m of THEME_MODES) expect(translate('en', `theme.${m}`)).toBeTruthy();
});

describe('the reader dark on its own', () => {
  it('darkens only the reader, and never lightens a dark app', () => {
    expect(sectionDark(false, 'read', true)).toBe(true);
    expect(sectionDark(false, 'today', true)).toBe(false);
    expect(sectionDark(false, 'read', false)).toBe(false);
    expect(sectionDark(true, 'read', false)).toBe(true);
  });
});
