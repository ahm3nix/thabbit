import { Directory, File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import type { DbBookId } from '@/lib/hadith';
import type { HadithPack, PackBook, QuranPack } from '@/lib/langPacks';
import { oneAtATime } from '@/lib/oneAtATime';
import { foldFor, isArabicScript, type Family, type QuranField } from '@/lib/search';

import { hadithDb } from './hadithBooks';
import { hadithDir, PACKS_ROOT as ROOT, quranDir } from './packDirs';

/**
 * Searching the downloaded languages — 2026-10-21: "search is not good … it
 * should also search the languages I downloaded".
 *
 * **The Qur'an** packs are folded in memory, one list of 6,236 a pack, the
 * first time a search needs them: 2–3MB each, the size of the bundled index.
 *
 * **The hadith** packs are far larger — up to 36,000 a language — so they are
 * folded once into their own database, `files/langpacks/search.db`, when the
 * download finishes. Packs downloaded before this existed are folded on their
 * first search. It sits beside the packs, outside `files/SQLite/`, so it never
 * goes into the Google backup: it is rebuilt from files that are themselves a
 * download.
 *
 * Reads the pack folders directly rather than through `langPacks.ts`, which
 * calls in here after a download: importing it back would be a cycle. Their
 * paths come from `packDirs.ts`, which both share.
 */

/** How a pack's text was folded: Arabic script if its first lines are, else the general fold. */
function familyOf(sample: readonly string[]): Family {
  return sample.slice(0, 20).some((s) => s && isArabicScript(s)) ? 'arabic' : 'other';
}

// ── The Qur'an ──────────────────────────────────────────────────────────────

const quranFolded = new Map<string, QuranField>();

/** A downloaded translation folded for searching, or null if its files are gone. */
function foldQuranPack(id: string): QuranField | null {
  const hit = quranFolded.get(id);
  if (hit) return hit;
  let dir: Directory;
  try {
    dir = quranDir(id);
  } catch {
    return null;
  }
  if (!dir.exists) return null;
  const raw: string[] = [];
  for (let s = 1; s <= 114; s++) {
    try {
      raw.push(...(JSON.parse(new File(dir, `${s}.json`).textSync()) as string[]));
    } catch {
      return null;
    }
  }
  const family = familyOf(raw);
  const field: QuranField = { id, family, texts: raw.map((t) => foldFor(family, t ?? '')) };
  quranFolded.set(id, field);
  return field;
}

/** The installed translations, folded — read from disk the first time, then held. */
export function quranPackFields(packs: readonly QuranPack[]): QuranField[] {
  return packs.map((p) => foldQuranPack(p.id)).filter((f): f is QuranField => !!f);
}

/** Whether every installed translation is already folded, so the screen knows to say "Preparing…". */
export function quranPacksReady(packs: readonly QuranPack[]): boolean {
  return packs.every((p) => quranFolded.has(p.id));
}

export function forgetQuranPack(id: string): void {
  quranFolded.delete(id);
}

// ── The hadith ──────────────────────────────────────────────────────────────

let opening: Promise<SQLiteDatabase> | null = null;

/** Writes to the search database, in turn: two languages at once would share one transaction and spoil each other. */
const queue = oneAtATime();

function searchDb(): Promise<SQLiteDatabase> {
  if (!opening) {
    opening = (async () => {
      const dir = new Directory(Paths.document, ROOT);
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      const db = await openDatabaseAsync('search.db', {}, dir.uri.replace(/^file:\/\//, '').replace(/\/$/, ''));
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS hpack (code TEXT NOT NULL, book TEXT NOT NULL, ord INTEGER NOT NULL, num TEXT NOT NULL, ch INTEGER NOT NULL, s TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS hpack_code ON hpack (code);
        CREATE TABLE IF NOT EXISTS hpack_ready (code TEXT PRIMARY KEY, family TEXT NOT NULL);
      `);
      return db;
    })().catch((e) => {
      opening = null;
      throw e;
    });
  }
  return opening;
}

/** Each printed number's place in the bundled book, for ordering a pack's hits. */
async function ordIndex(book: DbBookId): Promise<Map<string, number>> {
  const db = await hadithDb();
  const rows = await db.getAllAsync<{ num: string; ord: number }>('SELECT num, ord FROM hadith WHERE book = ?', book);
  return new Map(rows.map((r) => [r.num, r.ord]));
}

/**
 * Folds one downloaded language into the search database. Run after a
 * download, and on the first search for a pack downloaded before this.
 * Replaces whatever was there, in one transaction (expo's own
 * `withTransactionAsync`, never drizzle's — see `src/db/client.ts`).
 */
export function indexHadithPack(pack: HadithPack): Promise<void> {
  return queue(() => foldHadithPack(pack));
}

async function foldHadithPack(pack: HadithPack): Promise<void> {
  const dir = hadithDir(pack.code);
  if (!dir.exists) return;
  const rows: [PackBook, number, string, number, string][] = [];
  for (const book of pack.books) {
    const bookDir = new Directory(dir, book);
    if (!bookDir.exists) continue;
    const ords = book === 'nawawi' ? null : await ordIndex(book as DbBookId);
    for (const entry of bookDir.list()) {
      if (!(entry instanceof File) || !entry.name.endsWith('.json')) continue;
      const ch = Number(entry.name.replace(/\.json$/, ''));
      let texts: Record<string, string>;
      try {
        texts = JSON.parse(entry.textSync());
      } catch {
        continue;
      }
      for (const [num, text] of Object.entries(texts)) {
        const ord = ords ? ords.get(num) : Number(num);
        if (ord !== undefined && Number.isFinite(ord)) rows.push([book, ord, num, ch, text]);
      }
    }
  }
  const family = familyOf(rows.map((r) => r[4]));
  const db = await searchDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM hpack WHERE code = ?', pack.code);
    await db.runAsync('DELETE FROM hpack_ready WHERE code = ?', pack.code);
    const insert = await db.prepareAsync('INSERT INTO hpack (code, book, ord, num, ch, s) VALUES (?, ?, ?, ?, ?, ?)');
    try {
      for (const [book, ord, num, ch, text] of rows) {
        await insert.executeAsync([pack.code, book, ord, num, ch, foldFor(family, text)]);
      }
    } finally {
      await insert.finalizeAsync();
    }
    await db.runAsync('INSERT INTO hpack_ready (code, family) VALUES (?, ?)', pack.code, family);
  });
}

export async function dropHadithPack(code: string): Promise<void> {
  await queue(async () => {
    const db = await searchDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM hpack WHERE code = ?', code);
      await db.runAsync('DELETE FROM hpack_ready WHERE code = ?', code);
    });
  });
}

/** The installed languages not yet folded — the screen says "Preparing …" while they are. */
export async function hadithPacksUnready(packs: readonly HadithPack[]): Promise<HadithPack[]> {
  if (!packs.length) return [];
  const db = await searchDb();
  const ready = new Set((await db.getAllAsync<{ code: string }>('SELECT code FROM hpack_ready')).map((r) => r.code));
  return packs.filter((p) => !ready.has(p.code));
}

export type PackHadithRef = { book: PackBook; ord: number; num: string; code: string };

/**
 * Every hadith in the downloaded languages holding every word, as the query
 * folds against each pack's own family. Arabic script only meets an
 * Arabic-script pack, and anything else the rest.
 */
export async function findInHadithPacks(
  raw: string,
  queryFamily: Family,
  codes: readonly string[],
): Promise<PackHadithRef[]> {
  if (!codes.length) return [];
  const db = await searchDb();
  const ready = await db.getAllAsync<{ code: string; family: Family }>(
    `SELECT code, family FROM hpack_ready WHERE code IN (${codes.map(() => '?').join(',')})`,
    [...codes],
  );
  const out: PackHadithRef[] = [];
  for (const { code, family } of ready) {
    if ((queryFamily === 'arabic') !== (family === 'arabic')) continue;
    const tokens = foldFor(family, raw).split(' ').filter(Boolean);
    if (!tokens.length) continue;
    const rows = await db.getAllAsync<{ book: PackBook; ord: number; num: string }>(
      `SELECT book, ord, num FROM hpack WHERE code = ? AND ${tokens.map(() => 'instr(s, ?) > 0').join(' AND ')}`,
      [code, ...tokens],
    );
    for (const r of rows) out.push({ ...r, code });
  }
  return out;
}
