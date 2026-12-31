import { Directory, File, Paths } from 'expo-file-system';
import { useMemo } from 'react';
import { create } from 'zustand';

import { DB_BOOKS, type DbBookId } from '@/lib/hadith';
import {
  isSafeHadithCode,
  isSafePackId,
  PACK_BOOKS,
  parseInstalled,
  PACKS_KEY,
  splitHadith,
  withHadith,
  withoutHadith,
  withoutQuran,
  withQuran,
  type SlidRun,
  type HadithPack,
  type Installed,
  type PackBook,
  type QuranPack,
} from '@/lib/langPacks';

import { transaction } from './client';
import { chapterIndex } from './hadithBooks';
import { hadithDir, PACKS_ROOT as ROOT, quranDir } from './packDirs';
import { fetchHadithBook, fetchPackCatalogue, fetchQuranSurahs } from './packSource';
import { dropHadithPack, forgetQuranPack, indexHadithPack } from './packSearch';
import { getAllSettings, putSetting, useSettings } from './settings';

/**
 * Downloaded translations: fetched, cut into small files, kept, read back.
 *
 * Where they come from is `packSource.ts`. Follows `src/db/tafsir.ts`: JSON under `Paths.document`, read synchronously
 * with a cache, so a translation line draws in the same frame as the bundled
 * ones. **Outside `SQLite/`**, so outside Android's backup — this is a cache
 * of something anyone can download again, and a few hundred MB of it would
 * push the backup past Google's 25MB allowance (see `withBackupRules.js`).
 *
 * The installed list is a settings row, so a chip appears the moment a
 * download finishes. A restored backup can carry that row to a phone without
 * the files, so a pack only counts as installed while its folder exists.
 *
 *   langpacks/quran/<edition>/<surah>.json     ["ayah 1", "ayah 2", …]
 *   langpacks/hadith/<code>/<book>/<ch>.json   {"402.2": "…", …}
 *   (an-Nawawi's forty are filed as chapter 0)
 */


function writeJson(dir: Directory, name: string, value: unknown) {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const f = new File(dir, name);
  if (f.exists) f.delete();
  f.create();
  f.write(JSON.stringify(value));
}

function readJson<T>(file: File): T | null {
  try {
    return file.exists ? (JSON.parse(file.textSync()) as T) : null;
  } catch {
    return null;
  }
}

// ── What is installed ───────────────────────────────────────────────────────

function onDisk(i: Installed): Installed {
  return {
    quran: i.quran.filter((p) => quranDir(p.id).exists),
    hadith: i.hadith.filter((p) => hadithDir(p.code).exists),
  };
}

/** What is downloaded on this phone, live. */
export function useInstalledPacks(): Installed {
  const value = useSettings().get(PACKS_KEY);
  return useMemo(() => onDisk(parseInstalled(value)), [value]);
}

/** Read and written as one save, so two downloads finishing together are both kept on the list. */
async function changeInstalled(change: (now: Installed) => Installed): Promise<void> {
  await transaction(async () => {
    const now = parseInstalled((await getAllSettings()).get(PACKS_KEY));
    await putSetting(PACKS_KEY, JSON.stringify(change(now)));
  });
}

// ── Catalogue ───────────────────────────────────────────────────────────────

let catalogue: ReturnType<typeof fetchPackCatalogue> | null = null;

/** What can be downloaded, fetched once per launch. A failure is retried on the next call. */
export function fetchCatalogue() {
  if (!catalogue) {
    catalogue = fetchPackCatalogue().catch((e) => {
      catalogue = null;
      throw e;
    });
  }
  return catalogue;
}

// ── Downloads in progress ───────────────────────────────────────────────────

export type Progress = { done: number; total: number; error?: string };

/** Downloads under way, by `q:<id>` or `h:<code>`, so leaving the screen does not lose them. */
export const useDownloads = create<{ jobs: Record<string, Progress> }>(() => ({ jobs: {} }));

function setJob(key: string, p: Progress | null) {
  const jobs = { ...useDownloads.getState().jobs };
  if (p) jobs[key] = p;
  else delete jobs[key];
  useDownloads.setState({ jobs });
}

export async function downloadQuran(pack: QuranPack): Promise<void> {
  const key = `q:${pack.id}`;
  if (useDownloads.getState().jobs[key] && !useDownloads.getState().jobs[key].error) return;
  setJob(key, { done: 0, total: 1 });
  try {
    const surahs = await fetchQuranSurahs(pack, (done, total) => setJob(key, { done, total }));
    // Into a temporary folder, then renamed: a download cut off half-way must
    // not leave a folder that counts as installed.
    const dir = quranDir(pack.id); // throws on an unsafe id, before anything is written
    const part = new Directory(Paths.document, ROOT, 'quran', `${pack.id}.part`);
    if (part.exists) part.delete();
    for (const [s, list] of surahs) writeJson(part, `${s}.json`, list);
    if (dir.exists) dir.delete();
    part.rename(pack.id);
    await changeInstalled((now) => withQuran(now, pack));
    surahCache.clear();
    forgetQuranPack(pack.id);
    setJob(key, null);
  } catch (e) {
    setJob(key, { done: 0, total: 1, error: e instanceof Error ? e.message : String(e) });
  }
}

const muslimRuns = () => require('../hadith/muslimMoves.gen.json') as SlidRun[];

export async function downloadHadith(pack: HadithPack): Promise<void> {
  const key = `h:${pack.code}`;
  if (useDownloads.getState().jobs[key] && !useDownloads.getState().jobs[key].error) return;
  const books = pack.books;
  setJob(key, { done: 0, total: books.length });
  try {
    hadithDir(pack.code); // throws on an unsafe code, before anything is written
    const part = new Directory(Paths.document, ROOT, 'hadith', `${pack.code}.part`);
    if (part.exists) part.delete();
    let done = 0;
    for (const book of books) {
      const raw = (await fetchHadithBook(pack.code, book)) as Parameters<typeof splitHadith>[0];
      const index = book === 'nawawi' ? null : await chapterIndex(book as DbBookId);
      const files = splitHadith(raw, (num) => (index ? index.get(num) : 0), book === 'muslim' ? muslimRuns() : []);
      const dir = new Directory(part, book);
      for (const [ch, texts] of files) writeJson(dir, `${ch}.json`, texts);
      setJob(key, { done: ++done, total: books.length });
    }
    if (!part.exists) throw new Error('the source had none of these books');
    const dir = hadithDir(pack.code);
    if (dir.exists) dir.delete();
    part.rename(pack.code);
    await changeInstalled((now) => withHadith(now, pack));
    chapterCache.clear();
    // Folded for search now, while the download screen is still showing
    // progress; a failure here only means the first search folds it instead.
    await indexHadithPack(pack).catch(() => undefined);
    setJob(key, null);
  } catch (e) {
    const p = useDownloads.getState().jobs[key];
    setJob(key, { done: p?.done ?? 0, total: books.length, error: e instanceof Error ? e.message : String(e) });
  }
}

export async function deleteQuran(id: string): Promise<void> {
  const dir = quranDir(id);
  if (dir.exists) dir.delete();
  surahCache.clear();
  forgetQuranPack(id);
  await changeInstalled((now) => withoutQuran(now, id));
}

export async function deleteHadith(code: string): Promise<void> {
  const dir = hadithDir(code);
  if (dir.exists) dir.delete();
  chapterCache.clear();
  await dropHadithPack(code).catch(() => undefined);
  await changeInstalled((now) => withoutHadith(now, code));
}

/** Everything downloaded, for the space it takes. */
export function packStorageBytes(): number {
  try {
    const dir = new Directory(Paths.document, ROOT);
    return dir.exists ? (dir.size ?? 0) : 0;
  } catch {
    return 0;
  }
}

// ── Reading ─────────────────────────────────────────────────────────────────

const surahCache = new Map<string, string[] | null>();
const chapterCache = new Map<string, Record<string, string> | null>();

/** One ayah of a downloaded translation, or undefined if it is not on this phone. */
export function packAyah(id: string, surah: number, ayah: number): string | undefined {
  if (!isSafePackId(id)) return undefined; // a pick restored from a backup is not trusted
  const key = `${id}/${surah}`;
  if (!surahCache.has(key)) surahCache.set(key, readJson<string[]>(new File(quranDir(id), `${surah}.json`)));
  return surahCache.get(key)?.[ayah - 1];
}

/** One hadith of a downloaded language, or undefined if the source has none for it. */
export function packHadith(code: string, book: PackBook, ch: number, num: string): string | undefined {
  if (!isSafeHadithCode(code) || !PACK_BOOKS.includes(book)) return undefined;
  const key = `${code}/${book}/${ch}`;
  if (!chapterCache.has(key)) {
    chapterCache.set(key, readJson<Record<string, string>>(new File(hadithDir(code), book, `${ch}.json`)));
  }
  return chapterCache.get(key)?.[num];
}

/** Whether a downloaded language covers a book at all — the source does not have every book in every language. */
export function packCoversBook(pack: HadithPack, book: PackBook): boolean {
  return pack.books.includes(book);
}

export { DB_BOOKS };
