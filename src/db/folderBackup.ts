import { Directory, File } from 'expo-file-system';

import { BACKUP_MIME, serializeBackup } from '@/lib/backupFormat';
import { type DayStr } from '@/lib/dates';
import { oneAtATime } from '@/lib/oneAtATime';

import { buildBackup, isPickerCancelled } from './backup';
import { getAllSettings, putSetting } from './settings';

/**
 * The daily copy, written into a folder the user picked as well as inside the
 * app.
 *
 * Asked for on 2026-11-23: the copies in `autoBackup.ts` live in the app's
 * private folder, which no file manager can see and which uninstalling deletes.
 * "I will select where the daily backup file lives." So the user picks a folder
 * once (Downloads, the SD card, a Drive-synced folder), Android grants the app
 * a permission to it that lasts across restarts (expo-file-system takes the
 * persistable grant in `pickDirectoryAsync`), and each day's first launch
 * writes `thabbit-daily-YYYY-MM-DD.taahud` there and keeps the newest
 * {@link FOLDER_KEEP}. Only files with that prefix are ever deleted: the folder
 * is the user's, and anything else in it is not ours to touch.
 *
 * The folder's address is a `content://` URI, kept in settings that never
 * travel in a backup (`DEVICE_ONLY_SETTINGS`): another phone has no permission
 * to it. A failure (the folder deleted, the permission taken back, the SD card
 * out) is recorded, not shown at launch; the Backup screen says so and offers
 * to choose the folder again.
 */
export const BACKUP_FOLDER_URI_KEY = 'backup_folder_uri';
export const BACKUP_FOLDER_NAME_KEY = 'backup_folder_name';
/** The last day written, or `failed:<day>`. */
export const BACKUP_FOLDER_LAST_KEY = 'backup_folder_last';
/** Three, at his word (2026-11-23): "30 files in a folder is a lot". One would leave nothing to fall back on if today's copy were the bad one. */
export const FOLDER_KEEP = 3;
const PREFIX = 'thabbit-daily-';

export function folderFileName(day: DayStr): string {
  return `${PREFIX}${day}.taahud`;
}

/** Ours, and the day it is for; null for anything else in the folder. */
export function dayOfFolderFile(name: string): DayStr | null {
  const m = /^thabbit-daily-(\d{4}-\d{2}-\d{2})/.exec(name);
  return m ? (m[1] as DayStr) : null;
}

/** The names past the newest `keep` days — oldest first — that may be deleted. */
export function folderFilesToPrune(names: readonly string[], keep = FOLDER_KEEP): string[] {
  const ours = names.filter((n) => dayOfFolderFile(n) !== null).sort();
  return ours.slice(0, Math.max(0, ours.length - keep));
}

/** Opens the system folder picker; saves the choice. Null when dismissed. */
export async function chooseBackupFolder(): Promise<{ uri: string; name: string } | null> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch (e) {
    if (isPickerCancelled(e)) return null;
    throw e;
  }
  await putSetting(BACKUP_FOLDER_URI_KEY, dir.uri);
  await putSetting(BACKUP_FOLDER_NAME_KEY, dir.name);
  await putSetting(BACKUP_FOLDER_LAST_KEY, '');
  return { uri: dir.uri, name: dir.name };
}

export async function forgetBackupFolder(): Promise<void> {
  await putSetting(BACKUP_FOLDER_URI_KEY, '');
  await putSetting(BACKUP_FOLDER_NAME_KEY, '');
  await putSetting(BACKUP_FOLDER_LAST_KEY, '');
}

/**
 * Today's copy into the chosen folder, if there is a folder and today's copy is
 * not there yet. Never throws: it runs at launch.
 */
export function runFolderBackup(today: DayStr): Promise<FolderBackupResult> {
  return queue(() => copyToFolder(today));
}

type FolderBackupResult = 'none' | 'written' | 'already' | 'failed';

/** In turn: starting and returning to the app can both ask, and each would write a file for the day. */
const queue = oneAtATime();

async function copyToFolder(today: DayStr): Promise<FolderBackupResult> {
  const s = await getAllSettings();
  const uri = s.get(BACKUP_FOLDER_URI_KEY);
  if (!uri) return 'none';
  try {
    const dir = new Directory(uri);
    const names = dir.list().map((e) => e.name);
    // Android may add to a name it is given, so "already there" is any file for
    // today, not only the exact name — else a second launch would write "(1)".
    if (!names.some((n) => dayOfFolderFile(n) === today)) {
      const text = serializeBackup(await buildBackup());
      const file = dir.createFile(folderFileName(today), BACKUP_MIME);
      try {
        file.write(text);
      } catch (e) {
        // Left behind, a cut-off file would pass for today's copy on the next run.
        file.delete();
        throw e;
      }
    } else if (s.get(BACKUP_FOLDER_LAST_KEY) === today) {
      return 'already';
    }
    const entries = dir.list();
    for (const old of folderFilesToPrune(entries.map((e) => e.name))) {
      const entry = entries.find((e) => e.name === old);
      if (entry instanceof File) entry.delete();
    }
    await putSetting(BACKUP_FOLDER_LAST_KEY, today);
    return 'written';
  } catch {
    await putSetting(BACKUP_FOLDER_LAST_KEY, `failed:${today}`).catch(() => undefined);
    return 'failed';
  }
}
