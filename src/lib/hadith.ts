import type { Lang } from './i18n';
import { IS_PUBLIC_EDITION } from '@/mushaf/edition';

import { isPackKey, type PackKey } from './langPacks';

/**
 * The hadith books, the stars on them, and which translations a hadith shows.
 *
 * Pure, so jest can hold the rules; the text itself is bundled JSON built by
 * `scripts/build-hadith.py` and required only when a book is opened.
 *
 * **The Arabic is always shown.** A hadith is the Prophet's words; the English
 * and Urdu are there to read beside it, never instead of it. So the choice is
 * of the translations only, any mix of them, and none at all is allowed — that
 * is the Arabic on its own, which an Arabic reader will often want.
 *
 * Kept in the settings table, so a backup carries it without a migration:
 *
 *   hadith_translation   en,ur        (or "none")
 *   hfav_nawawi_12                    (one row per starred hadith)
 *
 * The star prefix is `hfav_`, not `fav_`: favourite ayahs own `fav_`, and
 * deleting one of their folders walks every `fav_` row.
 */

/** The bundled two, or a downloaded language as `x:<code>` — see `src/lib/langPacks.ts`. */
export type HadithLang = 'en' | 'ur' | PackKey;
export const HADITH_LANGS: ('en' | 'ur')[] = ['en', 'ur'];

export type Hadith = {
  n: number;
  /** From the Rowad editions on IslamHouse; the sunnah.com text has none. */
  title: { en: string; ur: string };
  ar: string;
  en: string;
  ur: string;
};

/**
 * The books, in the order the list shows them.
 *
 * an-Nawawi's Forty is small and has titles, so it stays bundled JSON. The
 * seven large books (added 2026-10-03, "add also hadith books, all") are
 * about 36,000 hadith and 110MB, which no JS bundle can hold: they live in a
 * read-only SQLite file built by `scripts/build-hadith-books.py` and opened
 * through `src/db/hadithBooks.ts`. Their chapter lists are small enough to be
 * bundled, in `books.gen.json`, so a book opens without waiting on the file.
 */
export type DbBookId = 'bukhari' | 'muslim' | 'abudawud' | 'tirmidhi' | 'nasai' | 'ibnmajah' | 'malik';
export type BookId = 'nawawi' | DbBookId;
export const DB_BOOKS: DbBookId[] = ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik'];
export const BOOKS: BookId[] = ['nawawi', ...DB_BOOKS];

export function isBook(id: string | undefined): id is BookId {
  return (BOOKS as string[]).includes(id ?? '');
}

export function isDbBook(id: string | undefined): id is DbBookId {
  return (DB_BOOKS as string[]).includes(id ?? '');
}

/** an-Nawawi's text, read the first time it is opened. */
export function bookText(id: 'nawawi'): readonly Hadith[] {
  switch (id) {
    case 'nawawi':
      return require('../hadith/nawawi.gen.json') as Hadith[];
  }
}

/**
 * One chapter of a large book, as `books.gen.json` stores it.
 *
 * `first`/`last` are the numbers the book prints ("402.2" is a real one);
 * `start` is the position of its first hadith in the book, 1-based.
 */
export type Chapter = {
  ch: number;
  /** English, from hadith-api; "" for a group the source left unfiled. */
  name: string;
  /** Arabic and Urdu, from `chapterNames.gen.json`; "" where no source has one. */
  nameAr: string;
  nameUr: string;
  first: string;
  last: string;
  total: number;
  start: number;
};

type BooksIndex = {
  version: number;
  books: Record<DbBookId, { total: number; noUrdu: number; translated?: boolean; chapters: [number, string, string, string, number, number][] }>;
};
const INDEX = require('../hadith/books.gen.json') as BooksIndex;
/** Built by `npm run hadith:chapters`, matched by name — see that script. */
const NAMES = require('../hadith/chapterNames.gen.json') as Record<DbBookId, Record<string, [string, string]>>;

/**
 * The hadith whose Urdu has منتر changed to رقیہ, as `book_num`. The one place
 * the app departs from the source's words, asked for by him on 2026-10-27 —
 * see `scripts/hadith/urdu-fixes.tsv` — so each says so under its Urdu.
 */
const JOINED = require('../hadith/joined.gen.json') as Record<string, string>;

/** The hadith this number's text is printed together with, or null when it has its own. */
export function joinedWith(book: DbBookId, num: string): string | null {
  return JOINED[`${book}_${num}`] ?? null;
}

const URDU_FIXED = new Set(require('../hadith/urduFixes.gen.json') as string[]);

export function urduFixed(book: DbBookId, num: string): boolean {
  return URDU_FIXED.has(`${book}_${num}`);
}

/** The version stamped on `hadith.db`; the unpacked copy is named after it. */
export const HADITH_DB_VERSION = INDEX.version;

export function bookTotal(id: BookId): number {
  return id === 'nawawi' ? 42 : INDEX.books[id].total;
}

export function chaptersOf(id: DbBookId): Chapter[] {
  return INDEX.books[id].chapters.map(([ch, name, first, last, total, start]) => {
    const [nameAr, nameUr] = NAMES[id]?.[String(ch)] ?? ['', ''];
    return { ch, name, nameAr, nameUr, first, last, total, start };
  });
}

/**
 * A chapter's name on one line, in the interface's language when a source has
 * it — for a screen title, where there is room for one. English otherwise.
 */
export function chapterTitle(c: Chapter, lang: Lang): string {
  if (lang === 'ur' && c.nameUr) return c.nameUr;
  if (lang === 'ar' && c.nameAr) return c.nameAr;
  return c.name;
}

/**
 * Which of a chapter's names to show, in order: the Arabic always, as the
 * hadith's own Arabic always is, then each translation switched on. A
 * translation the sources lack falls back to the English, so a chapter is never
 * left with only a name the reader did not ask for — or with nothing.
 */
export function chapterNameLines(c: Chapter, langs: readonly HadithLang[]): { lang: 'ar' | HadithLang; text: string }[] {
  const out: { lang: 'ar' | HadithLang; text: string }[] = [];
  if (c.nameAr) out.push({ lang: 'ar', text: c.nameAr });
  const wantEn = langs.includes('en') || (langs.includes('ur') && !c.nameUr);
  if (wantEn && c.name) out.push({ lang: 'en', text: c.name });
  if (langs.includes('ur') && c.nameUr) out.push({ lang: 'ur', text: c.nameUr });
  if (!out.length && c.name) out.push({ lang: 'en', text: c.name });
  return out;
}

/**
 * The name a chapter's screen is titled by: the first translation switched on
 * that the sources have, else the Arabic, else the English.
 *
 * It used to follow the interface language, so an English phone reading in
 * Urdu opened "Revelation" over Urdu chips. Reported on device, 2026-10-16.
 */
export function chapterTitleFor(c: Chapter, langs: readonly HadithLang[]): string {
  for (const k of langs) {
    if (k === 'ur' && c.nameUr) return c.nameUr;
    if (k === 'en' && c.name) return c.name;
  }
  return c.nameAr || c.name;
}

/**
 * A large-book hadith as the database holds it. `num` is a string because
 * the books number some hadith as "402.2", and that is how they are cited.
 */
export type BookHadith = {
  book: DbBookId;
  ord: number;
  num: string;
  ch: number;
  ar: string;
  en: string;
  ur: string;
  /** `[grader, grade]` pairs, verbatim from the source; empty when it gives none. */
  grades: [string, string][];
};

export const HADITH_TRANSLATION_KEY = 'hadith_translation';

/**
 * Whether this book has the bundled English and Urdu. Always, in the personal
 * build; in the public one its own translation arrives book by book, and a chip
 * that could only say "not translated" is better not shown.
 */
export function bookHasBundledLangs(book: BookId): boolean {
  return !IS_PUBLIC_EDITION || book === 'nawawi' || INDEX.books[book].translated === true;
}

/** Untouched: the translation in the app's own language, or the Arabic alone in Arabic. */
export function defaultHadithLangs(lang: Lang): HadithLang[] {
  return lang === 'ar' || !(HADITH_LANGS as string[]).includes(lang) ? [] : [lang];
}

export function parseHadithLangs(value: string | undefined, lang: Lang): HadithLang[] {
  if (value === undefined || value === '') return defaultHadithLangs(lang);
  if (value === 'none') return [];
  const parts = value.split(',');
  const picked = orderedLangs(parts.filter((k): k is HadithLang => (HADITH_LANGS as string[]).includes(k) || isPackKey(k)));
  return picked.length ? picked : defaultHadithLangs(lang);
}

/** Bundled first, then downloaded ones in the order they were switched on. */
function orderedLangs(picked: readonly HadithLang[]): HadithLang[] {
  return [...HADITH_LANGS.filter((k) => picked.includes(k)), ...picked.filter(isPackKey)];
}

export function serializeHadithLangs(picked: readonly HadithLang[]): string {
  const out = orderedLangs(picked);
  return out.length ? out.join(',') : 'none';
}

export function toggleHadithLang(picked: readonly HadithLang[], key: HadithLang): HadithLang[] {
  const next = picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key];
  return orderedLangs(next);
}

/**
 * What a list shows for a hadith: its title in the app's language.
 *
 * No source gives Arabic titles, and an English one in an Arabic list would be
 * the odd line out, so in Arabic it is the hadith's own opening — the list
 * clips it to a line or two.
 */
export function hadithTitle(h: Hadith, lang: Lang): string {
  if (lang === 'ar') return h.ar;
  return (lang === 'ur' ? h.title.ur : h.title.en) || h.ar;
}

type BookNameKey =
  | 'hadith.nawawi'
  | 'hadith.bukhari'
  | 'hadith.muslim'
  | 'hadith.abudawud'
  | 'hadith.tirmidhi'
  | 'hadith.nasai'
  | 'hadith.ibnmajah'
  | 'hadith.malik';

/** The book's name, and the Arabic one beside it. */
export const BOOK_NAME: Record<BookId, { key: BookNameKey; ar: string }> = {
  nawawi: { key: 'hadith.nawawi', ar: 'الأربعون النووية' },
  bukhari: { key: 'hadith.bukhari', ar: 'صحيح البخاري' },
  muslim: { key: 'hadith.muslim', ar: 'صحيح مسلم' },
  abudawud: { key: 'hadith.abudawud', ar: 'سنن أبي داود' },
  tirmidhi: { key: 'hadith.tirmidhi', ar: 'جامع الترمذي' },
  nasai: { key: 'hadith.nasai', ar: 'سنن النسائي' },
  ibnmajah: { key: 'hadith.ibnmajah', ar: 'سنن ابن ماجه' },
  malik: { key: 'hadith.malik', ar: 'موطأ مالك' },
};

export const HFAV_PREFIX = 'hfav_';
// The large books number some hadith with a decimal, "402.2".
const HFAV = /^hfav_([a-z]+)_(\d{1,4}(?:\.\d{1,2})?)$/;

export type HadithRef = { book: BookId; n: number };

export const hadithFavKey = ({ book, n }: HadithRef) => `${HFAV_PREFIX}${book}_${n}`;

/** Every starred hadith in the settings map, book by book in the book's order. */
export function starredHadith(settings: ReadonlyMap<string, string>): HadithRef[] {
  const out: HadithRef[] = [];
  for (const key of settings.keys()) {
    const m = HFAV.exec(key);
    if (!m || !isBook(m[1])) continue;
    out.push({ book: m[1], n: Number(m[2]) });
  }
  return out.sort((a, b) => BOOKS.indexOf(a.book) - BOOKS.indexOf(b.book) || a.n - b.n);
}

/**
 * The opening of a large-book hadith for a list row, once per bundled language
 * switched on, as the hadith screen itself shows them. A language this hadith
 * has no text in is left out (the hadith screen says so; a list row has no
 * room to). Nothing switched on, or nothing in what is, falls back to the
 * Arabic — a row is never blank.
 *
 * It used to give one opening in the *interface's* language, so with the Urdu
 * chip on, the chapter's hadith were listed in English. Reported 2026-10-16.
 */
export function bookHadithSnippets(
  h: Pick<BookHadith, 'ar' | 'en' | 'ur'>,
  langs: readonly HadithLang[],
): { script: 'en' | 'ur' | 'ar'; text: string }[] {
  const out: { script: 'en' | 'ur' | 'ar'; text: string }[] = [];
  for (const k of langs) {
    if (k === 'en' && h.en) out.push({ script: 'en', text: h.en });
    if (k === 'ur' && h.ur) out.push({ script: 'ur', text: h.ur });
  }
  return out.length ? out : [{ script: 'ar', text: arabicMatn(h.ar) }];
}

/**
 * A starred hadith's opening on the favourites list: the translations the
 * chips have on, and only those; the interface's language when they have none.
 *
 * Following the chips alone, as a chapter does, listed his Bukhari stars in
 * Arabic — the chips had no English or Urdu on — and so by their chains of
 * narrators: "حدثنا أبو اليمان…" four times over (reported 2026-10-27). A
 * favourites list is for finding a hadith again, which a chain cannot do. But
 * putting the interface language first *as well* showed English over his Urdu
 * on every row (2026-10-28: "i chose urdu why its coming half urdu half
 * english"), so it is now only the fallback.
 * Arabic only when nothing else is there, and then from the matn.
 */
export function favouriteSnippets(
  h: Pick<BookHadith, 'ar' | 'en' | 'ur'>,
  lang: Lang,
  langs: readonly HadithLang[],
): { script: 'en' | 'ur' | 'ar'; text: string }[] {
  const want = favouriteLangs(lang, langs);
  const chosen = bookHadithSnippets(h, want);
  // In Arabic with no translation on, the Arabic itself was asked for.
  if (!want.length || chosen.some((x) => x.script !== 'ar')) return chosen;
  // The language asked for is missing from this hadith's source: the other
  // translation, before a chain of narrators.
  const other = (['en', 'ur'] as const).find((k) => h[k]);
  return other ? [{ script: other, text: h[other] }] : chosen;
}

/** The languages a favourites row shows: the chips' translations, or the interface's when they have none. */
export function favouriteLangs(lang: Lang, langs: readonly HadithLang[]): HadithLang[] {
  const chosen = langs.filter((k) => k === 'en' || k === 'ur');
  return chosen.length ? chosen : defaultHadithLangs(lang);
}

/**
 * The Arabic from where the Prophet's words begin, for a list row.
 *
 * The large books' Arabic opens with the chain — "حَدَّثَنَا … عَنْ …" — and a
 * row clipped to two lines showed nothing else. sunnah.com sets the matn in
 * quotation marks, so the row starts at the first one. A text with no quote,
 * or one that opens only near its end, is kept whole: a few hadith quote a
 * single word at the close, and that is not where they begin.
 */
export function arabicMatn(ar: string): string {
  const q = ar.indexOf('"');
  if (q < 0 || q > ar.length * 0.8) return ar;
  const rest = ar.slice(q + 1).replace(/^[\s\u200e\u200f]+/, '');
  return rest || ar;
}
