/**
 * The traditional names of the thirty juz — each named for the words it opens
 * with.
 *
 * Checked 2026-10-02 against Wikipedia's table of the thirty juz (en.wikipedia.org/wiki/Juz'),
 * following the Indo-Pak usage he reads in where the two differ:
 *
 *  - **Juz 4 is «لن تنالوا»**, from 3:92, which is how the subcontinent names
 *    it and where page 62 of the bundled mushaf begins. The Arab convention
 *    starts the juz one ayah later and calls it «كل الطعام».
 *  - **Juz 29 is «تبارك الذي»**, the Indo-Pak name, where Wikipedia gives the
 *    single word «تبارك».
 *
 * Written without vowel marks, as the names are said rather than as the
 * ayahs are printed. These are names of the parts, not Qur'an text to be read.
 */
export const JUZ_NAMES: readonly string[] = [
  'الم',
  'سيقول',
  'تلك الرسل',
  'لن تنالوا',
  'والمحصنات',
  'لا يحب الله',
  'وإذا سمعوا',
  'ولو أننا',
  'قال الملأ',
  'واعلموا',
  'يعتذرون',
  'وما من دابة',
  'وما أبرئ',
  'ربما',
  'سبحان الذي',
  'قال ألم',
  'اقترب للناس',
  'قد أفلح',
  'وقال الذين',
  'أمن خلق',
  'اتل ما أوحي',
  'ومن يقنت',
  'وما لي',
  'فمن أظلم',
  'إليه يرد',
  'حم',
  'قال فما خطبكم',
  'قد سمع الله',
  'تبارك الذي',
  'عم',
];

/** The name of juz `n` (1-based), or an empty string outside 1–30. */
export function juzName(n: number): string {
  return JUZ_NAMES[n - 1] ?? '';
}
