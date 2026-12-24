import type { AyahRef } from '@/quran/text';

/**
 * Favourite ayahs, and the categories you file them under.
 *
 * Kept in the settings table, so a backup carries them without a migration:
 *
 *   fav_folders    [[1,"Sabr"],[2,"Du'as"]]
 *   fav_2_255      1,2            (an ayah in two categories)
 *   fav_1_5                       (a favourite in no category yet)
 *
 * One row per ayah because a backup refuses any value over a thousand
 * characters, and a list of every favourite would one day pass that. The folder
 * list is bounded instead: `MAX_FOLDERS` names of `MAX_NAME` characters stay
 * well under it.
 *
 * These categories are only for favourites. The reading categories — Seeing,
 * Memory and yours — are about pages and are untouched by this.
 */

export const FOLDERS_KEY = 'fav_folders';
export const FAV_PREFIX = 'fav_';

/**
 * Starred hadith have categories of their own (his ask of 2026-10-27, and his
 * pick: separate from the ayahs'), kept the same way under the hadith star's
 * prefix — `hfav_folders`, and `hfav_bukhari_7` = "1,2". A star written before
 * this holds '', which reads as "in no category", so nothing needed migrating.
 * `hfav_folders` cannot be mistaken for a star: a star's key ends in a number.
 */
export type FavKind = 'ayah' | 'hadith';
export const HADITH_FOLDERS_KEY = 'hfav_folders';
export const FAV_KINDS: Record<FavKind, { foldersKey: string; prefix: string }> = {
  ayah: { foldersKey: FOLDERS_KEY, prefix: FAV_PREFIX },
  hadith: { foldersKey: HADITH_FOLDERS_KEY, prefix: 'hfav_' },
};
export const MAX_FOLDERS = 20;
export const MAX_NAME = 30;

export type Folder = { id: number; name: string };
export type Favourite = { ref: AyahRef; folders: number[] };

export const favKey = ({ surah, ayah }: AyahRef) => `${FAV_PREFIX}${surah}_${ayah}`;

const KEY = /^fav_(\d{1,3})_(\d{1,3})$/;

export function parseFolders(value: string | undefined): Folder[] {
  if (!value) return [];
  try {
    const raw: unknown = JSON.parse(value);
    if (!Array.isArray(raw)) return [];
    const out: Folder[] = [];
    for (const item of raw) {
      if (!Array.isArray(item)) continue;
      const [id, name] = item as unknown[];
      if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) continue;
      if (typeof name !== 'string' || !name.trim()) continue;
      if (out.some((f) => f.id === id)) continue;
      out.push({ id, name: name.slice(0, MAX_NAME) });
    }
    return out.slice(0, MAX_FOLDERS);
  } catch {
    return [];
  }
}

export function serializeFolders(folders: readonly Folder[]): string {
  return JSON.stringify(folders.map((f) => [f.id, f.name]));
}

export function parseFolderIds(value: string): number[] {
  return [
    ...new Set(
      value
        .split(',')
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];
}

/** Every favourite in the settings map, in mushaf order. */
export function favouritesFrom(settings: ReadonlyMap<string, string>): Favourite[] {
  const out: Favourite[] = [];
  for (const [key, value] of settings) {
    const m = KEY.exec(key);
    if (!m) continue;
    out.push({ ref: { surah: Number(m[1]), ayah: Number(m[2]) }, folders: parseFolderIds(value) });
  }
  return out.sort((a, b) => a.ref.surah - b.ref.surah || a.ref.ayah - b.ref.ayah);
}

/** A new folder, or null for a blank name, a duplicate or a full list. */
export function addFolder(folders: readonly Folder[], name: string): { folders: Folder[]; id: number } | null {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME);
  if (!clean || folders.length >= MAX_FOLDERS) return null;
  if (folders.some((f) => f.name.toLowerCase() === clean.toLowerCase())) return null;
  const id = folders.reduce((m, f) => Math.max(m, f.id), 0) + 1;
  return { folders: [...folders, { id, name: clean }], id };
}
