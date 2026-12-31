import { Directory, File, Paths } from 'expo-file-system';

import { BACKUP_EXT, serializeBackup } from '@/lib/backupFormat';
import { type DayStr } from '@/lib/dates';

import { buildBackup } from './backup';

/**
 * A copy of everything, made by the app rather than remembered by the user.
 *
 * Exporting a backup has always worked and has always required somebody to
 * think of it. Nobody thinks of it before the day they need it — the clear
 * screen tapped one row too far, a restore of the wrong file, a phone that goes
 * in the wash — and on that day the question is not "can I export" but "what is
 * the newest copy I have".
 *
 * So the app keeps a few. One a day, at most, written the first time the app is
 * opened that day, and only ever the newest {@link KEEP} kept.
 *
 * **This is not a replacement for saving to a folder, and the Backup screen says
 * so in as many words.** These files live in the app's own storage, and they are
 * deliberately *outside* Android's own backup: `plugins/withBackupRules.js`
 * scopes that to `SQLite/` alone, because a snapshot is a whole duplicate of the
 * reading log and six of them in a cloud account is volume and exposure for no
 * recovery value the database beside them does not already provide. So these do
 * not travel to a new phone and uninstalling takes them with it. What they are
 * for is the mistake made *here* — a restore of the wrong file, a clear that
 * went one row too far — which is the failure a remote copy is slowest to fix.
 * A copy in Downloads is still the one that survives everything, and that one
 * still has to be asked for.
 *
 * Writing is cheap and silent, and a failure here is never surfaced: an
 * automatic backup that interrupts the user to report that it could not run is
 * worse than one that quietly did not.
 */

/** How many days of history to keep. Beyond this the oldest is dropped. */
export const KEEP = 5;

const FOLDER = 'backups';
const PREFIX = 'taahud-auto-';
const SUFFIX = BACKUP_EXT;
/** What snapshots were called before 2026-10-27; still listed, restored and pruned. */
const OLD_SUFFIX = '.json';

/** One saved snapshot, as the Backup screen lists them. */
export type Snapshot = {
  /** The file name, which is also its handle for reading and deleting. */
  name: string;
  /** The local day it was taken, out of the name rather than the filesystem. */
  day: DayStr;
  /** Bytes, or null when the file cannot be measured. */
  size: number | null;
  /** Made just before a restore replaced everything — see {@link saveBeforeRestore}. */
  beforeRestore?: boolean;
};

/** Copies made just before a restore: `taahud-before-restore-2026-12-31-142530.taahud`. */
const BEFORE_PREFIX = 'taahud-before-restore-';
/** How many of those to keep: enough that restoring twice in a row can still be undone. */
export const KEEP_BEFORE_RESTORE = 3;

function beforeRestoreName(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return `${BEFORE_PREFIX}${day}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}${SUFFIX}`;
}

/** The day out of such a name, or null for any other file. */
export function dayOfBeforeRestore(name: string): DayStr | null {
  const m = /^taahud-before-restore-(\d{4}-\d{2}-\d{2})-\d{6}\.taahud$/.exec(name);
  return m ? (m[1] as DayStr) : null;
}

/** Those copies, newest first. */
export function listBeforeRestore(): Snapshot[] {
  const dir = folder();
  if (!dir.exists) return [];
  const out: Snapshot[] = [];
  for (const entry of dir.list()) {
    if (!(entry instanceof File)) continue;
    const day = dayOfBeforeRestore(entry.name);
    if (day) out.push({ name: entry.name, day, size: entry.size, beforeRestore: true });
  }
  return out.sort((a, b) => (a.name < b.name ? 1 : -1));
}

/**
 * Keeps what is in the app now, just before a restore replaces it. The day's
 * automatic copy was made at its first launch and misses everything since, and
 * may be switched off altogether; this one is made either way.
 *
 * False when it could not be written, so the caller can ask before going on.
 */
export async function saveBeforeRestore(now = new Date()): Promise<boolean> {
  let file: File | null = null;
  try {
    const dir = folder();
    if (!dir.exists) dir.create({ intermediates: true });
    const text = serializeBackup(await buildBackup());
    file = new File(dir, beforeRestoreName(now));
    if (file.exists) file.delete();
    file.create();
    file.write(text);
  } catch {
    try {
      // Half a copy would be offered as a whole one.
      if (file?.exists) file.delete();
    } catch {
      // Nothing more to try.
    }
    return false;
  }
  try {
    for (const old of listBeforeRestore().slice(KEEP_BEFORE_RESTORE)) deleteSnapshot(old.name);
  } catch {
    // One copy too many is no reason to stop the restore.
  }
  return true;
}

function folder(): Directory {
  return new Directory(Paths.document, FOLDER);
}

function nameFor(day: DayStr): string {
  return `${PREFIX}${day}${SUFFIX}`;
}

/** The day out of a snapshot's name, or null for a file that is not one of ours. */
export function dayOfSnapshot(name: string): DayStr | null {
  const suffix = [SUFFIX, OLD_SUFFIX].find((s) => name.endsWith(s));
  if (!name.startsWith(PREFIX) || !suffix) return null;
  const day = name.slice(PREFIX.length, name.length - suffix.length);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? (day as DayStr) : null;
}

/**
 * Every snapshot on disk, newest first.
 *
 * Sorted by the day in the name rather than by a modification time. The name is
 * what the app decided; a timestamp is what the filesystem decided, and a copy,
 * a restore or a clock that moved would reorder the list without the files
 * having changed.
 */
export function listSnapshots(): Snapshot[] {
  const dir = folder();
  if (!dir.exists) return [];
  const out: Snapshot[] = [];
  for (const entry of dir.list()) {
    if (!(entry instanceof File)) continue;
    const day = dayOfSnapshot(entry.name);
    if (!day) continue;
    out.push({ name: entry.name, day, size: entry.size });
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

export function readSnapshot(name: string): string {
  return new File(Paths.document, FOLDER, name).textSync();
}

export function deleteSnapshot(name: string) {
  const file = new File(Paths.document, FOLDER, name);
  if (file.exists) file.delete();
}

/**
 * Writes today's snapshot if there is not one already, and prunes the rest.
 *
 * Returns what it did, so the Backup screen can say when the last one was taken
 * without the caller having to ask twice. Every failure is swallowed and
 * reported as `'failed'`: this runs at launch, behind the title card, and an
 * alert there about a backup nobody asked for would be the app interrupting
 * someone to tell them about its own housekeeping.
 */
export async function runAutoBackup(
  today: DayStr,
): Promise<{ result: 'written' | 'already' | 'failed'; name: string }> {
  const name = nameFor(today);
  try {
    const dir = folder();
    if (!dir.exists) dir.create({ intermediates: true });

    const file = new File(dir, name);
    if (file.exists) return { result: 'already', name };

    // Built before the file is created, so a failure half-way through leaves no
    // truncated snapshot sitting where a good one should be.
    const text = serializeBackup(await buildBackup());
    file.create();
    try {
      file.write(text);
    } catch (e) {
      // A full disk: a cut-off file would pass for today's copy on the next run.
      file.delete();
      throw e;
    }

    prune();
    return { result: 'written', name };
  } catch {
    return { result: 'failed', name };
  }
}

/**
 * Drops all but the newest {@link KEEP}.
 *
 * Separate from the write so that turning the feature off and on again, or
 * restoring a phone that had a deeper history, tidies itself up on the next run
 * rather than keeping whatever it found forever.
 */
export function prune() {
  try {
    for (const old of listSnapshots().slice(KEEP)) deleteSnapshot(old.name);
  } catch {
    // A snapshot that will not delete is a few kilobytes, not a problem.
  }
}

/** Removes every snapshot — what turning the feature off offers to do. */
export function clearSnapshots() {
  try {
    for (const s of listSnapshots()) deleteSnapshot(s.name);
  } catch {
    // As above.
  }
}
