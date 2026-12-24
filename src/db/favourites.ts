import {
  addFolder,
  FAV_KINDS,
  favKey,
  parseFolderIds,
  parseFolders,
  serializeFolders,
  type FavKind,
} from '@/lib/favourites';
import { hadithFavKey, type HadithRef } from '@/lib/hadith';
import type { AyahRef } from '@/quran/text';

import { deleteSetting, getAllSettings, getSetting, putSetting } from './settings';

/** Stars or unstars an ayah. Unstarring forgets its categories too. */
export async function setFavourite(ref: AyahRef, on: boolean): Promise<void> {
  if (on) {
    if ((await getSetting(favKey(ref))) === undefined) await putSetting(favKey(ref), '');
  } else {
    await deleteSetting(favKey(ref));
  }
}

/** Files a starred ayah in a category, or takes it out. Stars it if it was not. */
export async function toggleFolder(ref: AyahRef, folderId: number): Promise<void> {
  await toggleFolderAt(favKey(ref), folderId);
}

/** The same for any star, by its settings key — an ayah's or a hadith's. */
export async function toggleFolderAt(starKey: string, folderId: number): Promise<void> {
  const ids = parseFolderIds((await getSetting(starKey)) ?? '');
  const next = ids.includes(folderId) ? ids.filter((i) => i !== folderId) : [...ids, folderId];
  await putSetting(starKey, next.join(','));
}

/** A new ayah category; the ayah given, if any, goes straight into it. Null if refused. */
export async function createFolder(name: string, ref?: AyahRef): Promise<number | null> {
  return createFolderIn('ayah', name, ref ? favKey(ref) : undefined);
}

/** A new category of either kind; the star named, if any, goes straight into it. */
export async function createFolderIn(kind: FavKind, name: string, starKey?: string): Promise<number | null> {
  const { foldersKey } = FAV_KINDS[kind];
  const made = addFolder(parseFolders(await getSetting(foldersKey)), name);
  if (!made) return null;
  await putSetting(foldersKey, serializeFolders(made.folders));
  if (starKey) await toggleFolderAt(starKey, made.id);
  return made.id;
}

export async function renameFolder(id: number, name: string, kind: FavKind = 'ayah'): Promise<boolean> {
  const { foldersKey } = FAV_KINDS[kind];
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return false;
  const folders = parseFolders(await getSetting(foldersKey));
  if (folders.some((f) => f.id !== id && f.name.toLowerCase() === clean.toLowerCase())) return false;
  await putSetting(
    foldersKey,
    serializeFolders(folders.map((f) => (f.id === id ? { ...f, name: clean.slice(0, 30) } : f))),
  );
  return true;
}

/** Deletes a category. What was in it stays starred; it simply leaves it. */
export async function deleteFolder(id: number, kind: FavKind = 'ayah'): Promise<void> {
  const { foldersKey, prefix } = FAV_KINDS[kind];
  const all = await getAllSettings();
  await putSetting(foldersKey, serializeFolders(parseFolders(all.get(foldersKey)).filter((f) => f.id !== id)));
  for (const [key, value] of all) {
    // 'fav_' never matches a hadith's 'hfav_' row — the reason that prefix differs.
    if (!key.startsWith(prefix) || key === foldersKey) continue;
    const ids = parseFolderIds(value);
    if (ids.includes(id)) await putSetting(key, ids.filter((i) => i !== id).join(','));
  }
}

/** Stars or unstars a hadith. See `src/lib/hadith.ts` for the row it writes. */
export async function setHadithFavourite(ref: HadithRef, on: boolean): Promise<void> {
  if (on) {
    if ((await getSetting(hadithFavKey(ref))) === undefined) await putSetting(hadithFavKey(ref), '');
  } else {
    await deleteSetting(hadithFavKey(ref));
  }
}
