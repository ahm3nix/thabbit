import type { DbBookId } from '@/lib/hadith';

/**
 * The references in a source line, found so they can be tapped (asked for
 * 2026-10-24: "when I tap … the reference of a hadith it takes me to the
 * hadith in which it has taken"). "21:87 · Tirmidhi 3505" is an ayah and a
 * hadith; "Abū Dāwūd 5082 (ḥasan)" is a hadith with its grade beside it.
 *
 * Pure, so the test can run every reference in `duaContent.ts` through it.
 */

export type SourceSegment =
  | { kind: 'text'; text: string }
  | { kind: 'ayah'; text: string; surah: number; ayah: number; to: number }
  /** `printed` is the number in the text; `num` is the one `hadith.db` files it under. */
  | { kind: 'hadith'; text: string; book: DbBookId; printed: string; num: string };

/**
 * Every spelling the content uses: the English source lines, and the Arabic
 * and Urdu notes, which name the books in their own script (`REF` in
 * duaContent.ts) with the numbers left in Western digits.
 */
const BOOKS: [string, DbBookId][] = (
  [
    ['Abū Dāwūd', 'abudawud'],
    ['Abu Dawud', 'abudawud'],
    ['أبو داود', 'abudawud'],
    ['ابو داؤد', 'abudawud'],
    ['Ibn Mājah', 'ibnmajah'],
    ['Ibn Majah', 'ibnmajah'],
    ['ابن ماجه', 'ibnmajah'],
    ['ابن ماجہ', 'ibnmajah'],
    ["an-Nasa'i", 'nasai'],
    ['Nasāʾī', 'nasai'],
    ['النسائي', 'nasai'],
    ['نسائی', 'nasai'],
    ['Tirmidhī', 'tirmidhi'],
    ['Tirmidhi', 'tirmidhi'],
    ['الترمذي', 'tirmidhi'],
    ['ترمذی', 'tirmidhi'],
    ['Bukhārī', 'bukhari'],
    ['Bukhari', 'bukhari'],
    ['البخاري', 'bukhari'],
    ['بخاری', 'bukhari'],
    ['Muslim', 'muslim'],
    ['مسلم', 'muslim'],
  ] as [string, DbBookId][]
  // Longest first, so a longer name is never cut short by a shorter one.
).sort((a, b) => b[0].length - a[0].length);

/**
 * Printed references whose hadith is not the first one `hadith.db` files under
 * that number. hadith-api splits some numbers into narrations (3604, 3604.02);
 * the content means the second here — "whoever says three times when he
 * reaches the evening" — and 3604 itself is a different hadith. Found by
 * `scripts/build-hadith-refs.py --check` on 2026-10-24.
 */
const PINNED: Record<string, string> = {
  'tirmidhi 3604': '3604.02',
  // "Subḥān Allāh wa biḥamdih, astaghfirullāh wa atūbu ilayh" is the fourth narration of 484.
  'muslim 484': '1088',
};

/**
 * Muslim is printed by Fu'ad 'Abd al-Baqi's numbers and filed by hadith-api's
 * own, one per narration (2186 is row 5700). See `build-hadith-refs.py`.
 */
let muslim: Record<string, string> | undefined;
function muslimNum(printed: string): string | null {
  muslim ??= require('../hadith/muslimRefs.gen.json') as Record<string, string>;
  return muslim[printed] ?? null;
}

/** The number `hadith.db` files a printed reference under, or null when it has none. */
export function dbNum(book: DbBookId, printed: string): string | null {
  const pinned = PINNED[`${book} ${printed}`];
  if (pinned) return pinned;
  if (book === 'muslim') return muslimNum(printed);
  return printed;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERN = new RegExp(
  `(${BOOKS.map(([name]) => escape(name)).join('|')}) (\\d+)|\\b(\\d{1,3}):(\\d{1,3})(?:[–-](\\d{1,3}))?\\b`,
  'g',
);
const BOOK_OF = new Map(BOOKS);

/**
 * A source line cut into text, ayahs and hadith. Books the app does not carry
 * (Musnad Aḥmad) and grades in brackets stay text.
 */
export function parseSourceRefs(src: string): SourceSegment[] {
  const out: SourceSegment[] = [];
  let at = 0;
  for (const m of src.matchAll(PATTERN)) {
    const start = m.index ?? 0;
    let seg: SourceSegment | null = null;
    if (m[1] !== undefined) {
      const book = BOOK_OF.get(m[1])!;
      const num = dbNum(book, m[2]);
      if (num) seg = { kind: 'hadith', text: m[0], book, printed: m[2], num };
    } else {
      const surah = Number(m[3]);
      const ayah = Number(m[4]);
      if (surah >= 1 && surah <= 114 && ayah >= 1) {
        seg = { kind: 'ayah', text: m[0], surah, ayah, to: m[5] ? Number(m[5]) : ayah };
      }
    }
    if (!seg) continue;
    if (start > at) out.push({ kind: 'text', text: src.slice(at, start) });
    out.push(seg);
    at = start + m[0].length;
  }
  if (at < src.length) out.push({ kind: 'text', text: src.slice(at) });
  return out;
}

/** Whether a line has anything to tap. */
export function hasRefs(src: string): boolean {
  return parseSourceRefs(src).some((s) => s.kind !== 'text');
}
