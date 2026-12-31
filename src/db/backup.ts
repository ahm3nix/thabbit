import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import {
  BACKUP_KIND,
  BACKUP_MIME,
  BACKUP_VERSION,
  backupFileName,
  DEVICE_ONLY_SETTINGS,
  portableSettings,
  prepareBackup,
  serializeBackup,
  type Backup,
} from '@/lib/backupFormat';
import { coarsePlace, PRAYER_LOC_KEY } from '@/lib/prayer';
import { today } from '@/state/devClock';

import { db, transaction } from './client';
import {
  categories,
  categoryRanges,
  hadithCategories,
  hadithReads,
  hadithSpans,
  lineDays,
  memorized,
  pageCredit,
  pageState,
  reviews,
  settings,
  slips,
} from './schema';
import { SETTING_DEFAULTS_CLEARED } from './seed';

/**
 * JSON export and import of every table.
 *
 * Uses the current expo-file-system class API (`File`/`Paths`) — the legacy
 * function API throws unless imported from expo-file-system/legacy in SDK 57.
 */
export async function buildBackup(): Promise<Backup> {
  const [cat, ranges, rev, ps, mem, set, credit, lines, slipRows, hCat, hSpan, hRead] = await Promise.all([
    db.select().from(categories),
    db.select().from(categoryRanges),
    db.select().from(reviews),
    db.select().from(pageState),
    db.select().from(memorized),
    db.select().from(settings),
    db.select().from(pageCredit),
    db.select().from(lineDays),
    db.select().from(slips),
    db.select().from(hadithCategories),
    db.select().from(hadithSpans),
    db.select().from(hadithReads),
  ]);

  return {
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    tables: {
      categories: cat,
      categoryRanges: ranges,
      reviews: rev,
      pageState: ps,
      memorized: mem,
      // Not the phone's own: see `DEVICE_ONLY_SETTINGS`.
      settings: portableSettings(set).map((r) => (r.key === PRAYER_LOC_KEY ? { ...r, value: coarsePlace(r.value) } : r)),
      pageCredit: credit,
      lineDays: lines,
      slips: slipRows,
      hadithCategories: hCat,
      hadithSpans: hSpan,
      hadithReads: hRead,
    },
  };
}

/** Writes the backup to a file and hands it to the share sheet. */
export async function exportBackup(): Promise<{ uri: string; shared: boolean }> {
  const backup = await buildBackup();
  const file = new File(Paths.document, backupFileName());

  if (file.exists) file.delete();
  file.create();
  file.write(serializeBackup(backup));

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: BACKUP_MIME,
      dialogTitle: 'Save your hifz backup',
    });
  }
  return { uri: file.uri, shared: canShare };
}

/**
 * Writes the backup to a folder the user picks, and leaves it there.
 *
 * The share sheet was the only way out of the app, and on Android it is a list
 * of *apps* — WhatsApp, Drive, Gmail. Whether "save to this phone" appears in it
 * at all depends on what file manager the phone happens to ship, so a user who
 * wanted a copy on their own storage could tap Export, watch a sheet appear,
 * and end up with nothing on the device. Reported: *"when i export backup it
 * didn't save in local device storage"*.
 *
 * This is the other half: the system folder picker (Storage Access Framework on
 * Android), then the file is created **inside the folder the user chose** — so
 * it lands in Downloads, or on the SD card, or wherever they keep things, and it
 * is still there after the app is uninstalled.
 *
 * Returns null when the picker is dismissed, which is a choice rather than a
 * failure and must not be reported as one.
 */
export async function saveBackupToFolder(): Promise<{ name: string; uri: string } | null> {
  // Built before the picker opens, so a slow export cannot leave the user
  // looking at a folder chooser with nothing behind it.
  const backup = await buildBackup();

  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (e) {
    if (isPickerCancelled(e)) return null;
    throw e;
  }

  // `createFile` on a SAF folder goes through DocumentFile, which resolves a
  // name collision itself ("backup-2026-10-27 (1).taahud") rather than overwriting
  // whatever is already there. The name it settled on is read back off the file.
  const file = folder.createFile(backupFileName(), BACKUP_MIME);
  file.write(serializeBackup(backup));
  return { name: file.name, uri: file.uri };
}

/** Dismissing the folder picker, told apart from it going wrong. */
export function isPickerCancelled(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code ?? '';
  const message = e instanceof Error ? e.message : '';
  return /cancel/i.test(code) || /cancel/i.test(message);
}

/**
 * Replaces everything with the contents of a backup file.
 *
 * Destructive by design — a merge would silently double up reviews and corrupt
 * every count — so callers must confirm first.
 *
 * The `transaction` helper here is `src/db/client.ts`'s, not drizzle's — and
 * this function is why that helper exists. Drizzle's `db.transaction` commits
 * the moment an async callback suspends, so the `begin`/`commit` around this
 * bracketed nothing and every delete and insert ran unprotected. That made this
 * the most dangerous function in the app rather than the safest: a file that
 * failed half-way left the database emptied and only partly refilled, with
 * nothing to roll back — and the one escape hatch, restoring an older backup,
 * was the thing doing the damage.
 */
export async function importBackup(text: string): Promise<{ ok: true } | { ok: false; error: string }> {
  // Parsed, converted **and validated** before anything is deleted, so a file
  // this build cannot convert — or one carrying a row it cannot store — fails
  // while the user's current data is still there. See `prepareBackup`: the
  // order of those three is load-bearing.
  const prepared = prepareBackup(text, today());
  if (!prepared.ok) return { ok: false, error: prepared.error };

  const tables = prepared.tables;
  // This phone's own rows, kept across the restore — see `DEVICE_ONLY_SETTINGS`.
  const keep = (await db.select().from(settings)).filter((r) => DEVICE_ONLY_SETTINGS.includes(r.key));

  try {
    await transaction(async () => {
      // Children before parents: reviews and ranges reference categories.
      await db.delete(reviews);
      await db.delete(categoryRanges);
      await db.delete(pageState);
      await db.delete(memorized);
      await db.delete(settings);
      /*
       * Pages part-read and days of lines are replaced like everything else.
       *
       * They used to go on the floor, as live state rather than history — until
       * the streak began counting days of lines and Tracking began counting
       * lines towards the target. A file from before 2026-09-30 carries neither,
       * and restores with none. What must never happen is that the old ones
       * survive: the categories they name are about to be replaced, and a
       * credit left pointing at a new category's id would finish one of its
       * pages off somebody else's lines.
       */
      await db.delete(pageCredit);
      await db.delete(lineDays);
      // Before the categories, though nothing cascades: its ids would otherwise
      // be left naming categories the file is about to replace.
      await db.delete(slips);
      await db.delete(categories);
      // Hadith tracking is replaced with the rest; a file from before it
      // existed restores with none.
      await db.delete(hadithReads);
      await db.delete(hadithSpans);
      await db.delete(hadithCategories);

      const insert = async (table: Parameters<typeof db.insert>[0], rows: unknown[]) => {
        // SQLite caps variables per statement, so insert in modest batches.
        for (let i = 0; i < rows.length; i += 100) {
          const batch = rows.slice(i, i + 100);
          if (batch.length) await db.insert(table).values(batch as never);
        }
      };

      await insert(categories, tables.categories);
      // After the categories they belong to, for the same reason.
      await insert(categoryRanges, tables.categoryRanges);
      await insert(reviews, tables.reviews);
      await insert(pageState, tables.pageState);
      await insert(memorized, tables.memorized);
      await insert(settings, tables.settings);
      await insert(pageCredit, tables.pageCredit);
      await insert(lineDays, tables.lineDays);
      await insert(slips, tables.slips);
      await insert(hadithCategories, tables.hadithCategories);
      await insert(hadithSpans, tables.hadithSpans);
      await insert(hadithReads, tables.hadithReads);

      // Written after the file's own settings, so it wins over whatever the file
      // held. `clearSeededDefaults` deletes categories by name, and its guard is
      // a settings row — which a restore replaces wholesale. A file exported
      // before that row existed would arrive without it, and the next launch
      // would quietly delete the user's own Sabaq, Sabqi, Manzil and Dour. See
      // `src/db/seed.ts`, where that sweep is now retired outright.
      await db
        .insert(settings)
        .values({ key: SETTING_DEFAULTS_CLEARED, value: 'restored' })
        .onConflictDoNothing();
      for (const row of keep) {
        await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: { value: row.value } });
      }
    });
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'The backup could not be restored.',
    };
  }
}

/** Reads a backup the user picked from disk. */
export function readBackupFile(uri: string): string {
  const file = new File(uri);
  // A tapped file of any size would otherwise be read whole into memory. A
  // `content://` file may report no size: then it is read as before.
  if (typeof file.size === 'number' && file.size > MAX_BACKUP_BYTES) throw new Error('backup file too large');
  return file.textSync();
}

/**
 * A guard against a file that is no backup at all, not a limit on the log: it
 * must stay above anything the app could write. At 47 pages a day a packed
 * backup grows by about a megabyte a year. See `serializeBackup`.
 */
export const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
