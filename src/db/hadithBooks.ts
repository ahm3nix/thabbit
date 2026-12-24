import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { HADITH_DB_VERSION, type BookHadith, type DbBookId } from '@/lib/hadith';

import { HADITH_DB_ASSET } from './hadithAsset';

/**
 * The seven large hadith books, read from the prebuilt file in
 * `assets/hadith/hadith.db` (see `scripts/build-hadith-books.py`).
 *
 * **Unpacked once, into `files/hadith/`, never into `files/SQLite/`.** The
 * app's Android backup rules back up the whole `SQLite/` folder — that is
 * where the reading log lives (see `plugins/withBackupRules.js`). A 110MB
 * read-only book there would be uploaded on every backup and would push it
 * past Google's 25MB allowance, so the log would stop being backed up at all.
 * Kept beside it instead, the books are simply unpacked again from the APK on
 * a new phone.
 *
 * **Moved, not copied.** `Asset.downloadAsync` already writes the file out of
 * the APK into the cache; copying it on from there would hold two 110MB copies
 * and leave one behind. Moving it is a rename on the same disk.
 *
 * The file is named after its version, so an APK carrying a rebuilt one
 * unpacks it afresh and clears the old one away.
 */

const DIR_NAME = 'hadith';
const fileName = () => `hadith-${HADITH_DB_VERSION}.db`;

let opening: Promise<SQLiteDatabase> | null = null;

async function prepare(): Promise<SQLiteDatabase> {
  const dir = new Directory(Paths.document, DIR_NAME);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, fileName());

  if (!target.exists) {
    // Older versions out first: they are 110MB each.
    for (const entry of dir.list()) {
      if (entry instanceof File && entry.name !== fileName()) entry.delete();
    }
    const asset = Asset.fromModule(HADITH_DB_ASSET);
    await asset.downloadAsync();
    if (!asset.localUri) throw new Error('hadith.db could not be read out of the app');
    const unpacked = new File(asset.localUri);
    // Into a temporary name, then renamed: a move cut off half-way must not
    // leave a file that looks finished.
    const partial = new File(dir, `${fileName()}.part`);
    if (partial.exists) partial.delete();
    await unpacked.move(partial);
    await partial.move(target);
  }

  // `openDatabaseAsync` takes a plain path, not a file:// URI.
  return openDatabaseAsync(fileName(), {}, dir.uri.replace(/^file:\/\//, '').replace(/\/$/, ''));
}

/** The books' database, unpacked on first use. Retried on the next call if it fails. */
export function hadithDb(): Promise<SQLiteDatabase> {
  if (!opening) {
    opening = prepare().catch((e) => {
      opening = null;
      throw e;
    });
  }
  return opening;
}

/** Which chapter the bundled book files each printed number under — for cutting a download. */
export async function chapterIndex(book: DbBookId): Promise<Map<string, number>> {
  const db = await hadithDb();
  const rows = await db.getAllAsync<{ num: string; ch: number }>('SELECT num, ch FROM hadith WHERE book = ?', book);
  return new Map(rows.map((r) => [r.num, r.ch]));
}

type Row = { book: DbBookId; ord: number; num: string; ch: number; ar: string; en: string; ur: string; grades: string };

function parse(r: Row): BookHadith {
  let grades: [string, string][] = [];
  try {
    grades = JSON.parse(r.grades);
  } catch {
    grades = [];
  }
  return { book: r.book, ord: r.ord, num: r.num, ch: r.ch, ar: r.ar, en: r.en, ur: r.ur, grades };
}

/** A chapter's hadith, in order. */
export async function chapterHadith(book: DbBookId, ch: number): Promise<BookHadith[]> {
  const db = await hadithDb();
  const rows = await db.getAllAsync<Row>(
    'SELECT book, ord, num, ch, ar, en, ur, grades FROM hadith WHERE book = ? AND ch = ? ORDER BY ord',
    [book, ch],
  );
  return rows.map(parse);
}

/** One hadith by the number the book prints, with its neighbours' numbers. */
export async function hadithByNum(
  book: DbBookId,
  num: string,
): Promise<{ h: BookHadith; prev: string | null; next: string | null } | null> {
  const db = await hadithDb();
  const row = await db.getFirstAsync<Row>(
    'SELECT book, ord, num, ch, ar, en, ur, grades FROM hadith WHERE book = ? AND num = ?',
    [book, num],
  );
  if (!row) return null;
  const near = await db.getAllAsync<{ ord: number; num: string }>(
    'SELECT ord, num FROM hadith WHERE book = ? AND ord IN (?, ?)',
    [book, row.ord - 1, row.ord + 1],
  );
  return {
    h: parse(row),
    prev: near.find((x) => x.ord === row.ord - 1)?.num ?? null,
    next: near.find((x) => x.ord === row.ord + 1)?.num ?? null,
  };
}

/**
 * The number a book prints for the hadith at position `ord` — tracking keeps
 * places as positions, and Continue has to open one by its number.
 */
export async function numAtOrd(book: DbBookId, ord: number): Promise<string | null> {
  const db = await hadithDb();
  const row = await db.getFirstAsync<{ num: string }>('SELECT num FROM hadith WHERE book = ? AND ord = ?', [book, ord]);
  return row?.num ?? null;
}

/** Several hadith at once, for the favourites list. */
export async function hadithMany(refs: readonly { book: DbBookId; num: string }[]): Promise<BookHadith[]> {
  if (!refs.length) return [];
  const db = await hadithDb();
  const out: BookHadith[] = [];
  for (const { book, num } of refs) {
    const row = await db.getFirstAsync<Row>(
      'SELECT book, ord, num, ch, ar, en, ur, grades FROM hadith WHERE book = ? AND num = ?',
      [book, num],
    );
    if (row) out.push(parse(row));
  }
  return out;
}

/**
 * An async read for a screen: the value, whether the books are still being
 * unpacked, and the error if it failed. `key` re-runs it.
 */
export function useHadithRead<T>(read: () => Promise<T>, key: string): {
  data: T | undefined;
  error: boolean;
  retry: () => void;
} {
  const [state, setState] = useState<{ key: string; data?: T; error: boolean }>({ key: '', error: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    read().then(
      (data) => live && setState({ key, data, error: false }),
      () => live && setState({ key, error: true }),
    );
    return () => {
      live = false;
    };
    // `read` is rebuilt every render; `key` is what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const current = state.key === key;
  return {
    data: current ? state.data : undefined,
    error: current && state.error,
    retry: () => setAttempt((a) => a + 1),
  };
}
