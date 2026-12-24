import { eq } from 'drizzle-orm';

import { db } from './client';
import { settings } from './schema';
import { SETTING_ONBOARDED } from './seed';

/**
 * Whether the first-run screen has been seen.
 *
 * These two lived in `src/db/memorized.ts`, because the first run *was* the
 * memorized-pages editor: the app asked which pages you already knew before it
 * would show you anything. Nothing ever read that answer — no pace, no forecast
 * and no schedule was ever measured against it — so the editor is gone and the
 * flag it was wrapped around moved here, which is what it was always about.
 */
export async function isOnboarded(): Promise<boolean> {
  const [row] = await db
    .select()
    .from(settings)
    .where(eq(settings.key, SETTING_ONBOARDED))
    .limit(1);
  return row?.value === 'true';
}

export async function markOnboarded() {
  await db
    .insert(settings)
    .values({ key: SETTING_ONBOARDED, value: 'true' })
    .onConflictDoUpdate({ target: settings.key, set: { value: 'true' } });
}
