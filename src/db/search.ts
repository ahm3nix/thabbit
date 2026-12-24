import { BOOKS, bookText, DB_BOOKS, type BookHadith, type BookId, type DbBookId } from '@/lib/hadith';
import { byBookOrder, foldArabic, foldLatin, tokensFor, type HadithQuery, type QuranIndex } from '@/lib/search';

import { hadithDb } from './hadithBooks';
import { packHadith } from './langPacks';
import { findInHadithPacks } from './packSearch';

let index: QuranIndex | null = null;

/**
 * The folded Qur'an — about 3MB — read the first time Search is used and kept.
 * See `scripts/build-quran-search.py`.
 */
export function quranIndex(): QuranIndex {
  index ??= require('../quran/gen/search.json') as QuranIndex;
  return index;
}

/**
 * One hadith that matched, before its text is read. `field` is the text the
 * words were found in: 'ar', 'ur', 'en', or a downloaded language's code.
 */
export type HadithRef = { book: BookId; ord: number; num: string; field: string };

export type HadithHit = HadithRef & { ar: string; en: string; ur: string; /** The matching downloaded text, when `field` is a pack. */ pack?: string };

/** How many hadith texts a page of results reads at once. */
export const HADITH_PAGE = 50;

/**
 * Every hadith matching a query, as references in the order the books are
 * listed and then each book's own order — **all of them**, since 2026-10-21;
 * it used to stop at 50 found in whatever order the file happened to hold.
 * The texts are read a page at a time by `loadHadith`.
 *
 * Words are matched with `instr`, every word in one text: Arabic script
 * against the folded Arabic, then the folded Urdu (`ar_s`, `ur_s` — the source
 * Arabic is fully voweled, which a typed word never is); anything else against
 * the folded English (`en_s`, so "ismail" finds "Ismāʿīl"); and each against
 * the downloaded languages written the same way. Measured on a desktop at
 * 30–80ms a language over all 36,000; a phone is slower, so the screen asks on
 * a pause rather than on every key.
 */
export async function findHadith(
  query: Exclude<HadithQuery, { kind: 'empty' }>,
  packCodes: readonly string[],
): Promise<HadithRef[]> {
  const refs: HadithRef[] = [];

  if (query.kind === 'number') {
    const book = query.book;
    if (!book || book === 'nawawi') {
      const h = bookText('nawawi').find((x) => String(x.n) === query.num);
      if (h) refs.push({ book: 'nawawi', ord: h.n, num: String(h.n), field: 'ar' });
    }
    const dbBooks: DbBookId[] = book ? (book === 'nawawi' ? [] : [book]) : DB_BOOKS;
    if (dbBooks.length) {
      const db = await hadithDb();
      const rows = await db.getAllAsync<{ book: DbBookId; ord: number; num: string }>(
        `SELECT book, ord, num FROM hadith WHERE num = ? AND book IN (${dbBooks.map(() => '?').join(',')})`,
        [query.num, ...dbBooks],
      );
      for (const r of rows) refs.push({ ...r, field: 'ar' });
    }
    return byBookOrder(refs, BOOKS);
  }

  const arabic = query.family === 'arabic';
  const tokens = tokensFor(query.raw, query.family, arabic ? 'arabic' : 'latin');
  const seen = new Set<string>();
  const add = (r: HadithRef) => {
    const k = `${r.book}:${r.num}`;
    if (seen.has(k)) return;
    seen.add(k);
    refs.push(r);
  };

  if (tokens.length) {
    for (const h of bookText('nawawi')) {
      const fields: [string, string][] = arabic ? [['ar', foldArabic(h.ar)], ['ur', foldArabic(h.ur)]] : [['en', foldLatin(h.en)]];
      const hit = fields.find(([, x]) => tokens.every((t) => x.includes(t)));
      if (hit) add({ book: 'nawawi', ord: h.n, num: String(h.n), field: hit[0] });
    }
    const db = await hadithDb();
    const all = (col: string) => tokens.map(() => `instr(${col}, ?) > 0`).join(' AND ');
    const sql = arabic
      ? `SELECT book, ord, num, CASE WHEN ${all('ar_s')} THEN 'ar' ELSE 'ur' END AS field FROM hadith WHERE (${all('ar_s')}) OR (${all('ur_s')})`
      : `SELECT book, ord, num, 'en' AS field FROM hadith WHERE ${all('en_s')}`;
    const args = arabic ? [...tokens, ...tokens, ...tokens] : tokens;
    const rows = await db.getAllAsync<HadithRef>(sql, args);
    for (const r of rows) add(r);
  }

  for (const r of await findInHadithPacks(query.raw, query.family, packCodes)) {
    add({ book: r.book, ord: r.ord, num: r.num, field: r.code });
  }
  return byBookOrder(refs, BOOKS);
}

/** The texts of some found hadith, in the order given. */
export async function loadHadith(refs: readonly HadithRef[]): Promise<HadithHit[]> {
  const byBook = new Map<DbBookId, number[]>();
  for (const r of refs) if (r.book !== 'nawawi') byBook.set(r.book, [...(byBook.get(r.book) ?? []), r.ord]);
  const rows = new Map<string, Pick<BookHadith, 'ar' | 'en' | 'ur' | 'ch'>>();
  if (byBook.size) {
    const db = await hadithDb();
    for (const [book, ords] of byBook) {
      const found = await db.getAllAsync<BookHadith>(
        `SELECT ord, ch, ar, en, ur FROM hadith WHERE book = ? AND ord IN (${ords.map(() => '?').join(',')})`,
        [book, ...ords],
      );
      for (const f of found) rows.set(`${book}:${f.ord}`, f);
    }
  }
  const nawawi = bookText('nawawi');
  const out: HadithHit[] = [];
  for (const r of refs) {
    const h =
      r.book === 'nawawi'
        ? (() => {
            const n = nawawi.find((x) => x.n === r.ord);
            return n ? { ar: n.ar, en: n.en, ur: n.ur, ch: 0 } : undefined;
          })()
        : rows.get(`${r.book}:${r.ord}`);
    if (!h) continue;
    const isPack = !['ar', 'ur', 'en'].includes(r.field);
    out.push({ ...r, ar: h.ar, en: h.en, ur: h.ur, pack: isPack ? packHadith(r.field, r.book, h.ch, r.num) : undefined });
  }
  return out;
}
