import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import { oneAtATime } from '@/lib/oneAtATime';

import * as schema from './schema';

export const DATABASE_NAME = 'hifz.db';

/**
 * `enableChangeListener` is what makes `useLiveQuery` work: without it the hook
 * never re-runs on a write. Because SQLite is the live source of truth, zustand
 * is left to hold only ephemeral UI state (vision toggle, filters, sheet draft).
 */
export const sqliteDb = openDatabaseSync(DATABASE_NAME, { enableChangeListener: true });

export const db = drizzle(sqliteDb, { schema });

export type Db = typeof db;

/**
 * A transaction that actually holds across an `await`. **Use this, never
 * `db.transaction`.**
 *
 * Drizzle's expo driver is synchronous, and its `transaction` is written for
 * that: it runs `begin`, calls the callback, and runs `commit` on whatever comes
 * back. An `async` callback returns a promise at its first `await` — and every
 * drizzle builder is a thenable whose statement executes in a microtask — so the
 * order on the wire is `begin`, `commit`, then all the real work, outside any
 * transaction at all. The driver's own `rollback` never fires either, because
 * the failure arrives as a rejected promise rather than a synchronous throw.
 *
 * It is not a theoretical problem. It is what made a failed restore empty the
 * database and only partly refill it: see the note on `importBackup`.
 *
 * `withTransactionAsync` awaits the task before committing and rolls back if it
 * throws, and it runs on this same connection — so plain `db` calls inside the
 * callback land inside the transaction. There is deliberately no `tx` argument:
 * the thing that used to be handed out was the trap.
 *
 * Not `withExclusiveTransactionAsync`, which is the other one expo offers. That
 * hands back a *separate* connection, and `db` would quietly bypass it — every
 * statement would run outside the transaction again, which is the bug this
 * exists to remove.
 *
 * **One at a time, and never one inside another.** Overlapping saves wait their
 * turn — see `oneAtATime` for what they did to each other before. A save inside
 * a save would therefore wait for ever, so code that must run in both places is
 * a plain function its callers wrap (`clearWithin`, `recomputePages`).
 */
const queue = oneAtATime();

export function transaction<T>(work: () => Promise<T>): Promise<T> {
  return queue(async () => {
    let result!: T;
    await sqliteDb.withTransactionAsync(async () => {
      result = await work();
    });
    return result;
  });
}

/**
 * One setting, read **synchronously** — for the few answers the very first
 * frame has to have.
 *
 * Everything else waits for migrations and reads asynchronously, but the theme,
 * the language and the man/woman answer decide what the intro card *looks*
 * like, and it draws before any of that has run. Read late, a light-theme user
 * watched the card start in the night sky and jump to the day's mid-animation
 * — one of the start-up "glitches" reported on 2026-10-16.
 *
 * Never throws: on a fresh install the table does not exist yet, and the
 * answer is simply "nothing saved", which is what the defaults are for.
 */
export function readSettingSync(key: string): string | undefined {
  try {
    return sqliteDb.getFirstSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key])?.value;
  } catch {
    return undefined;
  }
}
