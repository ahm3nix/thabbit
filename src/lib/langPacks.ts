/**
 * Translations you can download, for the Qur'an and for the hadith books.
 *
 * Asked for on 2026-10-09: "languages can be downloadable for global hadith,
 * quran, ruqya, 99 names of Allah". English and Urdu stay bundled, as before;
 * anything else is fetched once, on request, and kept for offline use.
 *
 * Both sources are fawazahmed0's, served from jsDelivr, verbatim:
 *  - `quran-api@1` — 98 languages, several translators in most, about 2.3MB
 *    each;
 *  - `hadith-api@1` — the same source as the bundled books (see
 *    `scripts/build-hadith-books.py`), in Bengali, French, Indonesian,
 *    Russian, Tamil and Turkish, each for the books that exist in it.
 *
 * Pure, so it can be tested: the catalogue as the app shows it, how a
 * download is cut into the files the app reads, and the record of what is
 * installed. The fetching and the files are `src/db/langPacks.ts`.
 *
 * **A pick is `x:<id>`** — the edition id for the Qur'an (`ben-muhiuddinkhan`),
 * the language code for hadith (`ben`). It sits in the same settings rows as
 * the bundled `en` and `ur`, so one choice of languages carries on working the
 * way it always has.
 */
import { ayahCount } from './mushafNav';

/** The six large books that the app holds, plus an-Nawawi's forty. */
export const PACK_BOOKS = ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik', 'nawawi'] as const;
export type PackBook = (typeof PACK_BOOKS)[number];

export type PackKey = `x:${string}`;

export function isPackKey(k: string): k is PackKey {
  return k.startsWith('x:') && k.length > 2;
}

/**
 * A Qur'an pack's id becomes a folder name, so only plain names pass: never
 * `/`, `\` or `.`. Checked against both live catalogues on 2026-11-13 (492 +
 * 76 ids, the longest 23 characters). Do not widen it.
 */
export const isSafePackId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);

/** A hadith pack's code: three lower-case letters, as `hadithCatalogue` makes them. */
export const isSafeHadithCode = (code: unknown): code is string => typeof code === 'string' && /^[a-z]{3}$/.test(code);

export const packKey = (id: string): PackKey => `x:${id}`;
export const packId = (k: PackKey): string => k.slice(2);

/** One translation of the Qur'an, as installed or as offered. */
export type QuranPack = { id: string; language: string; author: string; rtl: boolean; /** Where the source versions its text: shown, and a newer one is offered. */ version?: string };

/** One language of hadith, as installed or as offered: the books it covers. */
export type HadithPack = { code: string; language: string; books: PackBook[]; rtl: boolean };

export type Installed = { quran: QuranPack[]; hadith: HadithPack[] };

export const PACKS_KEY = 'langpacks';

const EMPTY: Installed = { quran: [], hadith: [] };

/** The installed record, from its settings row. Anything unreadable is nothing installed. */
export function parseInstalled(value: string | undefined): Installed {
  if (!value) return EMPTY;
  try {
    const v = JSON.parse(value) as Partial<Installed>;
    const quran = Array.isArray(v.quran) ? v.quran.filter((p) => p && isSafePackId(p.id)) : [];
    const hadith = Array.isArray(v.hadith) ? v.hadith.filter((p) => p && isSafeHadithCode(p.code)) : [];
    return { quran, hadith };
  } catch {
    return EMPTY;
  }
}

export function withQuran(i: Installed, p: QuranPack): Installed {
  return { ...i, quran: [...i.quran.filter((x) => x.id !== p.id), p] };
}
export function withHadith(i: Installed, p: HadithPack): Installed {
  return { ...i, hadith: [...i.hadith.filter((x) => x.code !== p.code), p] };
}
export function withoutQuran(i: Installed, id: string): Installed {
  return { ...i, quran: i.quran.filter((x) => x.id !== id) };
}
export function withoutHadith(i: Installed, code: string): Installed {
  return { ...i, hadith: i.hadith.filter((x) => x.code !== code) };
}

/**
 * A chip's label: the language, and the translator only when two installed
 * translations share a language and the chips would otherwise read the same.
 */
export function quranPackLabel(p: QuranPack, all: readonly QuranPack[]): string {
  const twin = all.some((x) => x.id !== p.id && x.language === p.language);
  return twin ? `${p.language} · ${p.author}` : p.language;
}

/**
 * The bundled languages, which the catalogue leaves out: the app already has
 * them, and offering a second Urdu beside the first is how a list of chips
 * becomes a puzzle.
 */
const BUNDLED_LANGUAGES = new Set(['Arabic', 'English', 'Urdu']);

type RawQuranEdition = { name: string; author: string; language: string; direction: string };

/** quran-api's `editions.json`, as language → its translations, alphabetically. */
export function quranCatalogue(raw: Record<string, RawQuranEdition>): { language: string; packs: QuranPack[] }[] {
  const by = new Map<string, QuranPack[]>();
  for (const e of Object.values(raw)) {
    if (!isSafePackId(e?.name) || BUNDLED_LANGUAGES.has(e.language)) continue;
    const list = by.get(e.language) ?? [];
    list.push({ id: e.name, language: e.language, author: e.author || e.name, rtl: e.direction === 'rtl' });
    by.set(e.language, list);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([language, packs]) => ({ language, packs: packs.sort((a, b) => a.author.localeCompare(b.author)) }));
}

type RawHadithEditions = Record<string, { collection: { name: string; book: string; language: string; direction: string }[] }>;

/**
 * hadith-api's `editions.min.json`, as language → the books it has.
 *
 * Only the edition named `<code>-<book>` is taken: the source also carries
 * variants such as `ara-nawawi1` ("diacritics removed"), which are the same
 * text again, not another translation.
 */
export function hadithCatalogue(raw: RawHadithEditions): HadithPack[] {
  const by = new Map<string, HadithPack>();
  for (const book of PACK_BOOKS) {
    for (const e of raw[book]?.collection ?? []) {
      if (BUNDLED_LANGUAGES.has(e.language)) continue;
      const m = /^([a-z]{3})-([a-z]+)$/.exec(e.name);
      if (!m || m[2] !== book) continue;
      const pack = by.get(m[1]) ?? { code: m[1], language: e.language, books: [], rtl: e.direction === 'rtl' };
      if (!pack.books.includes(book)) pack.books.push(book);
      by.set(m[1], pack);
    }
  }
  return [...by.values()].sort((a, b) => a.language.localeCompare(b.language));
}

export const AYAHS_TOTAL = 6236;

/**
 * A downloaded translation, cut into one list per surah — the shape the
 * bundled text has, so a surah is read when it is opened and not before.
 *
 * Refuses an edition that does not hold the whole Qur'an: a missing ayah would
 * shift every one after it onto the wrong verse.
 */
export function splitQuran(raw: { quran?: { chapter: number; verse: number; text: string }[] }): Map<number, string[]> {
  const rows = raw.quran ?? [];
  if (rows.length !== AYAHS_TOTAL) throw new Error(`expected ${AYAHS_TOTAL} ayahs, got ${rows.length}`);
  const out = new Map<number, string[]>();
  for (const r of rows) {
    if (!Number.isInteger(r.chapter) || r.chapter < 1 || r.chapter > 114 || !Number.isInteger(r.verse) || r.verse < 1) {
      throw new Error(`bad ayah ${r.chapter}:${r.verse}`);
    }
    if (r.verse > ayahCount(r.chapter)) throw new Error(`bad ayah ${r.chapter}:${r.verse}`);
    const list = out.get(r.chapter) ?? [];
    list[r.verse - 1] = typeof r.text === 'string' ? r.text : '';
    out.set(r.chapter, list);
  }
  if (out.size !== 114) throw new Error(`expected 114 surahs, got ${out.size}`);
  for (const [s, list] of out) {
    // Object.keys, because `some` steps over an empty place in a list without looking.
    if (Object.keys(list).length !== ayahCount(s)) throw new Error(`surah ${s} has a gap`);
  }
  return out;
}

/** The number a book prints, as the bundled database writes it ("402.2" stays "402.2"). */
export function numText(n: number | string): string {
  const x = Number(n);
  return Number.isFinite(x) ? String(x) : String(n);
}

/** One run of Sahih Muslim numbers the source filed out of place; see `muslim_moves` in build-hadith-books.py. */
export type SlidRun = { blank: string[]; from: Record<string, string[]> };

/**
 * Sahih Muslim with each text at its own number. hadith-api files some of it
 * one to three numbers away, and a language made beside its Arabic slid with
 * it. The sign is the run's empty number: a language empty there is put right,
 * one with text there already follows the true numbers and is left alone. A run
 * with no empty number (two texts swapped) follows what the rest of the book did.
 */
export function straightenMuslim(texts: Map<string, string>, runs: readonly SlidRun[]): Map<string, string> {
  const has = (n: string) => !!texts.get(n)?.trim();
  const slid = (r: SlidRun) => r.blank.every((n) => !has(n));
  const signed = runs.filter((r) => r.blank.length);
  const whole = signed.length > 0 && signed.every(slid);
  const out = new Map(texts);
  for (const run of runs) {
    if (!(run.blank.length ? slid(run) : whole)) continue;
    for (const [num, from] of Object.entries(run.from)) {
      const text = from.filter(has).map((n) => texts.get(n)!.trim()).join('\n\n');
      if (text) out.set(num, text);
      else out.delete(num);
    }
  }
  return out;
}

/**
 * One downloaded book, cut into one file per chapter of the bundled book —
 * joined on the printed number, as the bundled Urdu is, and filed under the
 * chapter the bundled database files that number under (so the repaired
 * chapters of `build-hadith-books.py` hold here too). Numbers the bundled book
 * does not have are dropped; nothing is filed by guess.
 */
export function splitHadith(
  raw: { hadiths?: { hadithnumber: number | string; text: string }[] },
  chapterOf: (num: string) => number | undefined,
  slid: readonly SlidRun[] = [],
): Map<number, Record<string, string>> {
  const out = new Map<number, Record<string, string>>();
  let texts = new Map<string, string>();
  for (const h of raw.hadiths ?? []) {
    if (typeof h.text === 'string' && h.text.trim()) texts.set(numText(h.hadithnumber), h.text);
  }
  if (slid.length) texts = straightenMuslim(texts, slid);
  for (const [num, text] of texts) {
    const ch = chapterOf(num);
    if (ch === undefined) continue;
    const file = out.get(ch) ?? {};
    file[num] = text;
    out.set(ch, file);
  }
  return out;
}
