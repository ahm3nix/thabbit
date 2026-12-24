import { backupDatabaseAsync, openDatabaseSync } from 'expo-sqlite';

import { DATABASE_NAME, sqliteDb } from './client';
import { getSetting, putSetting } from './settings';

/**
 * A copy of the database taken before migrations run, kept one generation deep.
 *
 * **Why this exists.** Every other safety net in this app depends on the user
 * having exported recently. Restoring a backup is the only way back from a
 * damaged database, and the export screen is somewhere people visit rarely — so
 * the moment most likely to damage the database is also the moment they are
 * least likely to be covered for. This app has emptied its own database once
 * already, from a restore that ran outside the transaction it claimed to be in
 * (see `importBackup`), and a migration is the same kind of event: a schema
 * change that touches every row, run automatically at launch, with no undo.
 *
 * So the snapshot is taken by the app rather than asked of the user, and it is
 * taken at the one instant that is always before the risk and always after the
 * last good state: the launch on which a new migration is about to run.
 *
 * **Only when the schema is actually about to change.** Copying the whole
 * database on every launch would cost a growing user hundreds of milliseconds
 * and a duplicate of their data every time they open the app, to protect against
 * nothing — the overwhelming majority of launches run no migration at all. The
 * marker below records which migration the stored copy was taken before, so the
 * work happens on the launch after an update and never again.
 *
 * **One generation, deliberately.** Two snapshots means twice the disk for a
 * second-best copy, and the older one is by definition further from what the
 * user has now. The copy is replaced each time the schema moves.
 *
 * **`backupDatabaseAsync`, not a file copy.** The database runs in WAL mode with
 * a change listener, so at any instant part of the committed state can be in
 * `-wal` rather than the main file. Copying `hifz.db` on its own can therefore
 * capture a torn database that looks intact. This uses SQLite's own online
 * backup API, which is built for exactly this and takes a consistent copy of a
 * live database.
 */

/** The snapshot file, beside the real database in the same directory. */
export const SNAPSHOT_NAME = 'hifz.pre-migration.db';

/**
 * Which migration the stored snapshot was taken before. Compared against the
 * count of migrations this build ships, so the copy is refreshed exactly once
 * per schema change rather than on every launch.
 */
export const SETTING_SNAPSHOT_AT = 'snapshot_before_migration';

/**
 * Takes the snapshot if this build has migrations the stored copy predates.
 *
 * **Never throws.** A phone with no room, a locked file, a platform where this
 * fails — none of them are a reason to refuse to start the app. The snapshot is
 * insurance, and insurance that prevents the thing it insures from running is
 * worse than none. The caller gets a plain report of what happened for the
 * settings screen; nothing else depends on it.
 */
export async function snapshotBeforeMigrations(
  migrationCount: number,
): Promise<{ taken: boolean; reason: 'up-to-date' | 'written' | 'failed' }> {
  try {
    const stored = Number(await getSetting(SETTING_SNAPSHOT_AT));
    // A stored marker equal to or beyond this build's migration count means the
    // copy already sits at or after the last schema change: nothing to do.
    if (Number.isFinite(stored) && stored >= migrationCount) {
      return { taken: false, reason: 'up-to-date' };
    }

    const dest = openDatabaseSync(SNAPSHOT_NAME);
    try {
      await backupDatabaseAsync({ sourceDatabase: sqliteDb, destDatabase: dest });
    } finally {
      // Closed whatever happened: leaving a second connection open to a file in
      // the same directory is how you get a locked database later.
      dest.closeSync();
    }

    // Written only after the copy succeeded, so a failed attempt is retried on
    // the next launch rather than recorded as done.
    await putSetting(SETTING_SNAPSHOT_AT, String(migrationCount));
    return { taken: true, reason: 'written' };
  } catch {
    return { taken: false, reason: 'failed' };
  }
}

/**
 * Where the snapshot sits, relative to the app's files directory — for pulling
 * it off a device with `adb`, which is the whole point of having it.
 *
 * expo-sqlite's default directory is `filesDir/SQLite` (`SQLiteModule.kt`), so
 * this is beside `hifz.db` itself.
 */
export const SNAPSHOT_PATH = `SQLite/${SNAPSHOT_NAME}`;

/** The live database, named here so the two paths read together. */
export const DATABASE_PATH = `SQLite/${DATABASE_NAME}`;
