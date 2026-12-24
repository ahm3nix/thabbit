/**
 * Which script a piece of the user's own text is written in.
 *
 * A category has one name, and the user writes it in whichever script they think
 * in — "Sabaq" or "سبق", not both. Nothing asks them which; the text says so
 * itself, and everything that draws a name reads it from here so that an Arabic
 * name is set in Amiri and right-aligned rather than falling into the Latin UI
 * face at a Latin size.
 *
 * Deliberately not `Intl` or a locale setting. The question is about *this
 * string*, not about the phone, and a user reading an English interface may well
 * name their revision in Arabic.
 */

/**
 * The Arabic script blocks, and only those.
 *
 * `0600–06FF` is Arabic proper, `0750–077F` its supplement, `08A0–08FF` the
 * extended-A block (which carries several marks used in Qur'anic orthography),
 * and `FB50–FDFF`/`FE70–FEFF` the presentation forms an IME or a paste from
 * elsewhere can still produce. Persian and Urdu letters live inside these too,
 * so "سبق" and "منزل" are recognised whichever keyboard typed them.
 */
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * True when the text carries any Arabic letter at all.
 *
 * **Any, not most.** A name is short, and one Arabic word in it is enough to
 * mean the name is Arabic — "سبق 2" is an Arabic name with a digit on the end,
 * and setting it in the Latin face because half its characters are ASCII would
 * be the wrong answer for the half that matters. Latin text with no Arabic in it
 * is the only thing this says no to.
 */
export function isArabicText(text: string): boolean {
  return ARABIC.test(text);
}
