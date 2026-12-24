/**
 * Which plural form a number takes, per language.
 *
 * Kept apart from the catalogue so it can be tested without importing several
 * hundred strings, and because it is the one piece of the translation layer that
 * is arithmetic rather than wording.
 *
 * English has two forms and Arabic has six, which is the whole reason this file
 * exists: a catalogue that only knows "one" and "other" cannot say "صفحتان" for
 * two pages, and writing "2 صفحة" instead is the kind of wrong that makes a user
 * assume the app was translated by a machine.
 *
 * Urdu takes two forms like English, *not* six like Arabic. It is written in the
 * same script and the temptation is to give it Arabic's rules, but CLDR is
 * explicit: `one` for exactly one, `other` for everything else — Urdu has no
 * dual, so "دو صفحے" is a plain plural and nothing special happens at two.
 */
export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/**
 * CLDR's rules for the two languages this app speaks, and no attempt at a
 * general implementation.
 *
 * Arabic, from CLDR:
 *  - 0 → zero, 1 → one, 2 → two
 *  - n % 100 in 3..10 → few (3 صفحات … 10 صفحات)
 *  - n % 100 in 0..2 (but n itself larger) or 11..99 → many (11 صفحة)
 *  - anything else → other (100 صفحة, 101 صفحة)
 *
 * The rules below are written for integers, because almost every count in this
 * app is a whole number of pages, days or entries. The exception is the plan
 * card's measured average, so a fraction is answered before they run — see the
 * note on the guard.
 */
export function pluralCategory(lang: 'en' | 'ar' | 'ur', count: number): PluralCategory {
  const n = Math.abs(count);
  // A fraction is never the singular. `Math.round` used to be applied first,
  // which was harmless while every count in the app was a whole number of pages
  // — and then the plan card started printing a measured average, and 0.6
  // rounded to 1 and came out as "0.6 page". CLDR agrees: a visible decimal
  // takes the plural form in all three of these languages.
  if (!Number.isInteger(n)) return 'other';
  if (lang === 'en' || lang === 'ur') return n === 1 ? 'one' : 'other';

  if (n === 0) return 'zero';
  if (n === 1) return 'one';
  if (n === 2) return 'two';
  const mod100 = n % 100;
  if (mod100 >= 3 && mod100 <= 10) return 'few';
  if (mod100 >= 11 && mod100 <= 99) return 'many';
  return 'other';
}

/**
 * The order to fall back through when a catalogue entry does not spell out every
 * form. `other` is always present — the type demands it — so this always lands.
 *
 * Most counted strings in this app do not need all six: "N pages logged" reads
 * correctly in Arabic with `few` and `many` written out and everything else
 * falling through to `other`. Requiring all six would mean six near-identical
 * lines per string, which is how a catalogue rots.
 */
export function pluralFallbacks(category: PluralCategory): PluralCategory[] {
  switch (category) {
    case 'zero':
      return ['zero', 'many', 'other'];
    case 'one':
      return ['one', 'other'];
    case 'two':
      return ['two', 'few', 'other'];
    case 'few':
      return ['few', 'many', 'other'];
    case 'many':
      return ['many', 'other'];
    default:
      return ['other'];
  }
}
