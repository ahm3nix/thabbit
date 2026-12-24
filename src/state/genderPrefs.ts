import { create } from 'zustand';

/**
 * Man or woman — asked first, since 2026-10-09.
 *
 * His words: "for women women voice, for men men voice, also themes for men and
 * women should be different … the app ask for gender first". It decides two
 * things and nothing else:
 *
 *  - **the voice** that says the spoken reminders (`src/lib/reminders.ts` picks
 *    the channel, and so the sound, by it);
 *  - **a faint wash of pink** in the ground of the screens, for women. Only the
 *    ground: an all-pink theme was shown to him and turned down — "just
 *    watermark like small paint pink in background, not all pink". See
 *    `withWash` in `src/theme.ts`.
 *
 * Same arrangement as `themePrefs`: zustand holds the live copy, the settings
 * row (`SETTING_GENDER`) is the record, `Boot` hydrates it. **Null means not
 * asked yet**, which is every install from before this existed; it draws and
 * sounds as a man's until answered, which is how the app looked and sounded
 * before, and Today asks once.
 */
export type Gender = 'man' | 'woman';

export const GENDERS: Gender[] = ['man', 'woman'];

type GenderPrefs = {
  gender: Gender | null;
  setGender: (gender: Gender) => void;
};

export const useGenderPrefs = create<GenderPrefs>((set) => ({
  gender: null,
  setGender: (gender) => set({ gender }),
}));

export function parseGender(value: string | undefined): Gender | null {
  return value === 'man' || value === 'woman' ? value : null;
}

export function hydrateGender(saved: string | undefined) {
  const g = parseGender(saved);
  if (g) useGenderPrefs.getState().setGender(g);
}

/** What the app draws and says: the answer, or a man's until there is one. */
export function effectiveGender(g: Gender | null): Gender {
  return g ?? 'man';
}

/** The answer itself, null while unasked — for the question's own screens. */
export const useGenderAnswer = (): Gender | null => useGenderPrefs((s) => s.gender);

/** What to draw and say. */
export const useGender = (): Gender => useGenderPrefs((s) => effectiveGender(s.gender));
