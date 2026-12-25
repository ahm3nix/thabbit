import { eq } from 'drizzle-orm';

import { today } from '@/state/devClock';
import { db } from './client';
import { settings } from './schema';

export const SETTING_ONBOARDED = 'onboarded';
export const SETTING_REMINDER_TIME = 'reminder_time';
/** Surah al-Kahf on Fridays: `HH:MM` is on, absent or empty is off. */
export const SETTING_KAHF_REMIND = 'kahf_remind';
/**
 * Whether the app-wide reminder is switched on — `'on'` or absent.
 *
 * There was no such row while that reminder was a repeating alarm: Android held
 * one whether or not the app ever ran again, so "is it on" could be answered by
 * asking what was queued. Reminders now stand down on a day already read, which
 * means a queue the app refills on every launch — and an empty queue no longer
 * distinguishes *switched off* from *not yet filled*. See `reminderSources`.
 */
export const SETTING_REMINDER_ON = 'reminder_on';
/** Page the reader reopens on. Persisted because "where was I" outlives a launch. */
export const SETTING_LAST_READ_PAGE = 'last_read_page';
/**
 * Retired: `reader_category`, the category the reader recorded into.
 *
 * It persisted so that opening Read directly carried on filing pages where the
 * last session did. That turned out to be the wrong thing to remember — the user
 * went straight to the mushaf to read Surah Kahf, having tapped nothing, and the
 * pages were filed under Sabaq because Sabaq was yesterday's reading. Recording
 * now follows how you got in: a category card on Today, or the chip in the
 * reader. Neither is remembered past the session. See the note on `recordingId`
 * in `app/(tabs)/read.tsx`.
 *
 * Old installs still have the row. Nothing reads it, and `importBackup` will
 * carry it through a restore harmlessly; it is not worth a migration.
 */
/** Marks the one-time removal of the old seeded categories as done. */
export const SETTING_DEFAULTS_CLEARED = 'defaults_cleared';
/**
 * Light, dark, or follow the phone. Lives here rather than in zustand alone
 * because it is a standing preference; `src/state/themePrefs.ts` holds the live
 * copy and explains why there are two.
 */
export const SETTING_THEME = 'theme';
/** The mushaf dark on its own while the app is light: '1' or '0'. */
export const SETTING_READER_DARK = 'reader_dark';
/**
 * Interface language — `system`, `en` or `ar`. Same arrangement as the theme:
 * the settings row is the record, `src/state/langPrefs.ts` holds the live copy,
 * and the store answers before there is a database to read this from.
 */
export const SETTING_LANGUAGE = 'language';
/** Man or woman — see `src/state/genderPrefs.ts`. Absent until asked. */
export const SETTING_GENDER = 'gender';
/**
 * The day the full intro card was last shown. No longer written: since
 * 2026-10-27 the full card plays on every open. Kept so the row an older
 * version left behind stays device-only and out of backups.
 */
export const SETTING_INTRO_DAY = 'intro_full_day';
/**
 * Marks the one-time rebuild of `page_state` from the review log as done.
 *
 * Needed because the cache was never written by the three functions through
 * which every page a real user has ever read arrives — see `advancePageState`.
 * That is fixed going forward, but it leaves every existing install with an
 * empty table and a wall of grey tiles behind months of reading. The value is
 * the day it ran, which is the useful thing to know if it ever has to be looked
 * at; its presence is the guard.
 */
export const SETTING_STRENGTH_BACKFILLED = 'strength_backfilled';

/**
 * Nothing is seeded any more.
 *
 * Categories are the user's own — an empty Today screen with an "Add category"
 * button is the intended first launch — and the settings rows that used to be
 * written here belonged to the 30-day juz rotation, which the bookmark model
 * replaced. Every remaining setting is written on demand by the screen that owns
 * it, so there is nothing left to prepare at boot.
 */

/**
 * Retired. It records that it ran and deletes nothing.
 *
 * It used to remove the four categories older installs were seeded with —
 * Sabaq, Sabqi, Manzil, Dour — if they had no reviews against them, once, with a
 * settings row as the guard against ever running twice.
 *
 * **Those are the names people actually use.** A user who makes their own Sabaq
 * is indistinguishable from the seed by name, so the only thing standing between
 * their categories and this sweep was that one settings row — and `importBackup`
 * replaces the whole settings table with the file's. Restoring a backup exported
 * before the row existed dropped the guard, and the next launch deleted every
 * empty Sabaq and Sabqi the user had made. Their reviews stayed in the table
 * pointing at ids nobody held any more (foreign keys are off, so nothing cleaned
 * up after it), the reader's saved category no longer resolved, and reading
 * started landing in whatever category happened to be first.
 *
 * The install it was written for is long past. This is left as a no-op that
 * still writes the flag, so nothing about boot changes shape and no build can
 * bring the sweep back by accident.
 */
export async function clearSeededDefaults() {
  const [done] = await db
    .select()
    .from(settings)
    .where(eq(settings.key, SETTING_DEFAULTS_CLEARED))
    .limit(1);
  if (done) return;

  await db
    .insert(settings)
    .values({ key: SETTING_DEFAULTS_CLEARED, value: today() })
    .onConflictDoNothing();
}
