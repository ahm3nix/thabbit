/**
 * Searching the Qur'an and the hadith by words or by number — asked for on
 * 2026-10-16: "add search in hadith & Quran, I can search any ayah or hadith by
 * writing or giving number".
 *
 * Pure, so jest checks it. The fold is the same rule as
 * `scripts/searchfold.py`, which built the indexes it is compared against, and
 * both are held to `scripts/searchfold-cases.json`.
 */
import type { BookId } from './hadith';

const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۨ-ۭـ࣓-ࣿ‌‍‏]/g;
const FOLD: Record<string, string> = {
  أ: 'ا', إ: 'ا', آ: 'ا', ٱ: 'ا', ٲ: 'ا', ٳ: 'ا',
  ى: 'ي', ی: 'ي', ې: 'ي', ے: 'ي', ئ: 'ي',
  ک: 'ك', ڪ: 'ك',
  ة: 'ه', ۃ: 'ه', ہ: 'ه', ھ: 'ه', ۀ: 'ه',
  ؤ: 'و', ء: '',
};
const FOLD_RE = new RegExp(`[${Object.keys(FOLD).join('')}]`, 'g');

/** Arabic script, Arabic or Urdu: marks off, letter variants together. */
export function foldArabic(text: string): string {
  return text
    .replace(MARKS, '')
    .replace(FOLD_RE, (c) => FOLD[c] ?? c)
    .replace(/[^\p{L}\p{N}_]+/gu, ' ')
    .trim()
    .replace(/ +/g, ' ');
}

/** Latin: lower case, accents and apostrophes off ("Ismāʿīl" is "ismail"), punctuation to spaces. */
export function foldLatin(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[ʿʾʻʼ'’‘`]/g, '')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isArabicScript(text: string): boolean {
  return /[؀-ۿ]/.test(text);
}

/**
 * Any other script — Bengali, Tamil, Cyrillic, Devanagari, and the Latin of
 * French or Turkish — for the downloaded languages (2026-10-21: "search is not
 * good for … any other language"). `foldLatin` throws away everything outside
 * a–z, which turned a Bengali query into nothing at all; this keeps every
 * letter and its marks, and only takes the accents off Latin, Greek and
 * Cyrillic (U+0300–036F), which is all a typed query ever leaves out.
 */
export function foldText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_]+/gu, ' ')
    .trim()
    .replace(/ +/g, ' ');
}

/**
 * How a text is folded: Arabic script (Arabic, Urdu, Persian…), the bundled
 * English, or anything else.
 */
export type Family = 'arabic' | 'latin' | 'other';

export function foldFor(family: Family, text: string): string {
  return family === 'arabic' ? foldArabic(text) : family === 'latin' ? foldLatin(text) : foldText(text);
}

/** What a query is written in: Arabic script, plain Latin, or another script. */
export function queryFamily(text: string): Family {
  if (isArabicScript(text)) return 'arabic';
  return foldText(text) === foldLatin(text) ? 'latin' : 'other';
}

/** The query's words, folded the way a text of `family` was. Empty if they cannot meet. */
export function tokensFor(raw: string, query: Family, field: Family): string[] {
  // Arabic script only meets Arabic script; anything else meets the rest, and
  // a Bengali query against the English simply folds to nothing.
  if ((query === 'arabic') !== (field === 'arabic')) return [];
  return foldFor(field, raw).split(' ').filter(Boolean);
}

/**
 * The script of the first letter that is neither Arabic nor Latin, or null.
 * Used to say "nothing on this phone is written in this script" rather than
 * an empty list (2026-10-21: "if it needs details tell me … connect internet").
 */
export function otherScript(text: string): string | null {
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (!/\p{L}/u.test(ch) || c < 0x0250 || (c >= 0x0600 && c <= 0x08ff) || (c >= 0x1e00 && c <= 0x1eff)) continue;
    for (const [name, lo, hi] of SCRIPTS) if (c >= lo && c <= hi) return name;
    return 'other';
  }
  return null;
}

const SCRIPTS: [string, number, number][] = [
  ['greek', 0x0370, 0x03ff],
  ['cyrillic', 0x0400, 0x052f],
  ['armenian', 0x0530, 0x058f],
  ['hebrew', 0x0590, 0x05ff],
  ['devanagari', 0x0900, 0x097f],
  ['bengali', 0x0980, 0x09ff],
  ['gurmukhi', 0x0a00, 0x0a7f],
  ['gujarati', 0x0a80, 0x0aff],
  ['oriya', 0x0b00, 0x0b7f],
  ['tamil', 0x0b80, 0x0bff],
  ['telugu', 0x0c00, 0x0c7f],
  ['kannada', 0x0c80, 0x0cff],
  ['malayalam', 0x0d00, 0x0d7f],
  ['sinhala', 0x0d80, 0x0dff],
  ['thai', 0x0e00, 0x0e7f],
  ['georgian', 0x10a0, 0x10ff],
  ['hangul', 0x1100, 0x11ff],
  ['ethiopic', 0x1200, 0x139f],
  ['khmer', 0x1780, 0x17ff],
  ['kana', 0x3040, 0x30ff],
  ['han', 0x3400, 0x9fff],
  ['hangul', 0xac00, 0xd7af],
];

/** Western or Eastern Arabic digits, as typed on either keyboard, to Western. */
function westernDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export type SurahName = { id: number; name: string; nameAr: string };

export type QuranQuery =
  | { kind: 'ayah'; surah: number; ayah: number }
  | { kind: 'page'; page: number }
  /** A bare number: could be a page, a surah or both — the screen offers each. */
  | { kind: 'number'; n: number }
  /**
   * Words. `surah` is set when the words are also a surah's name — "انسان",
   * "نور", "mary" — and the screen offers the surah beside the ayahs. Until
   * 2026-10-21 such a word opened the surah and searched for nothing, so
   * «انسان» found none of its 163 ayahs.
   */
  | { kind: 'text'; raw: string; family: Family; tokens: string[]; surah?: number }
  | { kind: 'empty' };

const PAGE_WORDS = ['page', 'p', 'صفحه', 'ص'];
const ARTICLE = /^(al|an|ar|as|at|ad|az|ash) ?/;

function bareLatin(text: string): string {
  return foldLatin(text).replace(ARTICLE, '').replace(/ /g, '');
}

function bareArabic(text: string): string {
  return foldArabic(text).replace(/^سوره /, '').replace(/^ال/, '').replace(/ /g, '');
}

function surahByName(word: string, surahs: readonly SurahName[]): number | null {
  const latin = bareLatin(word);
  const arabic = bareArabic(word);
  for (const s of surahs) {
    if (latin.length >= 3 && bareLatin(s.name) === latin) return s.id;
    if (arabic.length >= 2 && bareArabic(s.nameAr) === arabic) return s.id;
  }
  // A beginning long enough to mean one surah: "baqar", "kahf".
  if (latin.length >= 4) {
    const hits = surahs.filter((s) => bareLatin(s.name).startsWith(latin));
    if (hits.length === 1) return hits[0].id;
  }
  return null;
}

/**
 * What a Qur'an search box holds: an ayah ("2:255", "2 255", "baqarah 255",
 * "البقرة ٢٥٥"), a page ("page 300", "صفحہ 300"), a surah by name, a bare
 * number, or words.
 */
export function parseQuranQuery(raw: string, surahs: readonly SurahName[]): QuranQuery {
  const q = westernDigits(raw).trim();
  if (!q) return { kind: 'empty' };

  let m = /^(\d{1,3})\s*[:.\-/ ]\s*(\d{1,3})$/.exec(q);
  if (m) return { kind: 'ayah', surah: Number(m[1]), ayah: Number(m[2]) };

  m = /^(\d{1,3})$/.exec(q);
  if (m) return { kind: 'number', n: Number(m[1]) };

  const words = q.split(/\s+/);
  const last = words[words.length - 1];
  if (words.length >= 2 && /^\d{1,3}$/.test(last)) {
    const head = words.slice(0, -1).join(' ');
    if (PAGE_WORDS.includes(head.toLowerCase()) || PAGE_WORDS.includes(foldArabic(head))) {
      return { kind: 'page', page: Number(last) };
    }
    const surah = surahByName(head, surahs);
    if (surah) return { kind: 'ayah', surah, ayah: Number(last) };
  }
  const surah = surahByName(q, surahs);
  const family = queryFamily(q);
  const tokens = foldFor(family, q).split(' ').filter(Boolean);
  if (!tokens.length) return surah ? { kind: 'text', raw: q, family, tokens, surah } : { kind: 'empty' };
  return surah ? { kind: 'text', raw: q, family, tokens, surah } : { kind: 'text', raw: q, family, tokens };
}

/** The folded Qur'an, as `scripts/build-quran-search.py` writes it. */
export type QuranIndex = { v: number; counts: number[]; ar: string[]; en: string[]; ur: string[] };

/**
 * A text to search beside the bundled three — a downloaded translation, folded
 * by its family, one string per ayah in mushaf order. `id` is its pack key.
 */
export type QuranField = { id: string; family: Family; texts: readonly string[] };

/** `field` is 'ar', 'en', 'ur', or the pack key of a downloaded translation. */
export type AyahHit = { surah: number; ayah: number; field: string; exact: boolean };

/**
 * Every ayah holding every word of the query, in any text written the way it
 * was typed — Arabic script against the Arabic, the Urdu and any Arabic-script
 * download; anything else against the English and the other downloads.
 * Whole-phrase matches first, then in mushaf order. **All of them** since
 * 2026-10-21 — the first 60 were all it used to give.
 */
export function searchQuran(
  index: QuranIndex,
  query: { raw: string; family: Family },
  extra: readonly QuranField[] = [],
): { hits: AyahHit[]; total: number } {
  const fields = [
    { id: 'ar', family: 'arabic' as Family, texts: index.ar },
    { id: 'ur', family: 'arabic' as Family, texts: index.ur },
    { id: 'en', family: 'latin' as Family, texts: index.en },
    ...extra,
  ]
    .map((f) => ({ ...f, tokens: tokensFor(query.raw, query.family, f.family) }))
    .filter((f) => f.tokens.length > 0);
  const exact: AyahHit[] = [];
  const loose: AyahHit[] = [];
  let i = 0;
  for (let s = 0; s < index.counts.length; s++) {
    for (let a = 1; a <= index.counts[s]; a++, i++) {
      for (const f of fields) {
        const text = f.texts[i];
        if (!text || !f.tokens.every((tk) => text.includes(tk))) continue;
        const hit: AyahHit = { surah: s + 1, ayah: a, field: f.id, exact: text.includes(f.tokens.join(' ')) };
        (hit.exact ? exact : loose).push(hit);
        break;
      }
    }
  }
  const all = [...exact, ...loose];
  return { hits: all, total: all.length };
}

/** Each book's names as people type them, in three scripts. */
const BOOK_WORDS: Record<BookId, string[]> = {
  bukhari: ['bukhari', 'bukhaari', 'بخاري', 'البخاري', 'صحيح البخاري'],
  muslim: ['muslim', 'مسلم', 'صحيح مسلم'],
  abudawud: ['abu dawud', 'abu dawood', 'abudawud', 'ابو داود', 'ابوداود', 'ابو داوود'],
  tirmidhi: ['tirmidhi', 'tirmizi', 'ترمذي', 'الترمذي'],
  nasai: ['nasai', 'nasa i', 'نسائي', 'النسائي'],
  ibnmajah: ['ibn majah', 'ibnmajah', 'ابن ماجه', 'ابن ماجة'],
  malik: ['malik', 'muwatta', 'مالك', 'موطا', 'الموطا'],
  nawawi: ['nawawi', 'نووي', 'النووي', 'اربعين'],
};

export function bookByName(text: string): BookId | null {
  const latin = foldLatin(text);
  const arabic = foldArabic(text);
  for (const [book, words] of Object.entries(BOOK_WORDS) as [BookId, string[]][]) {
    for (const w of words) {
      if ((latin && foldLatin(w) === latin) || (arabic && foldArabic(w) === arabic)) return book;
    }
  }
  return null;
}

export type HadithQuery =
  | { kind: 'number'; book: BookId | null; num: string }
  /**
   * Words. A book named first ("muslim mercy") no longer narrows the search
   * by itself — "muslim" and "malik" are words too — it is offered instead as
   * `only`: the book, and the words without its name.
   */
  | { kind: 'text'; raw: string; family: Family; tokens: string[]; only?: { book: BookId; rest: string } }
  | { kind: 'empty' };

/** "bukhari 1", "بخاری ١", "1" (in the book chosen), or words. */
export function parseHadithQuery(raw: string): HadithQuery {
  const q = westernDigits(raw).trim();
  if (!q) return { kind: 'empty' };
  let m = /^(\d{1,5}(?:\.\d{1,2})?)$/.exec(q);
  if (m) return { kind: 'number', book: null, num: m[1] };
  m = /^(.+?)\s*[#:]?\s*(\d{1,5}(?:\.\d{1,2})?)$/.exec(q);
  if (m) {
    const book = bookByName(m[1]);
    if (book) return { kind: 'number', book, num: m[2] };
  }
  const family = queryFamily(q);
  const tokens = foldFor(family, q).split(' ').filter(Boolean);
  if (!tokens.length) return { kind: 'empty' };
  const words = q.split(/\s+/);
  for (let n = Math.min(3, words.length - 1); n >= 1; n--) {
    const book = bookByName(words.slice(0, n).join(' '));
    if (book) return { kind: 'text', raw: q, family, tokens, only: { book, rest: words.slice(n).join(' ') } };
  }
  return { kind: 'text', raw: q, family, tokens };
}

/** Results in the order the books are listed in, then each book's own order. */
export function byBookOrder<T extends { book: BookId; ord: number }>(hits: T[], books: readonly BookId[]): T[] {
  const rank = new Map(books.map((b, i) => [b, i]));
  return [...hits].sort((x, y) => (rank.get(x.book) ?? 99) - (rank.get(y.book) ?? 99) || x.ord - y.ord);
}
