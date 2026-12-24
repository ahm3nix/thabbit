import { eq, inArray } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useEffect } from 'react';
import { create } from 'zustand';

import { chunk } from '@/lib/chunk';

import { db } from './client';
import { settings } from './schema';

export const settingsQuery = db.select().from(settings);

/**
 * One setting, once. For the values that are needed before any screen mounts —
 * `useSettings` is a live query and cannot run until migrations have finished.
 */
export async function getSetting(key: string): Promise<string | undefined> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  return row?.value;
}

/**
 * Every setting, once — the same "before any screen mounts" case `getSetting`
 * serves, for the callers that need several at a time. `Boot` hydrates the
 * eight feature switches from one read rather than eight.
 */
export async function getAllSettings(): Promise<Map<string, string>> {
  const rows = await db.select().from(settings);
  return new Map(rows.map((r) => [r.key, r.value]));
}

export async function putSetting(key: string, value: string) {
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
}

/**
 * Every setting, live — **one subscription for the whole app.**
 *
 * `useSettings` used to be its own live query in every component that called
 * it: some thirty across the app, five or six on Today alone, and every write
 * to the table (a du'a count tapped, a chip toggled) re-ran all of them and
 * re-rendered each one separately. Found in the 2026-10-16 sweep while looking
 * at why the app felt sticky. Now `SettingsFeed`, mounted once in `Boot`, holds
 * the single query and everything else reads its copy.
 */
const useSettingsStore = create<{ map: Map<string, string> }>(() => ({ map: new Map() }));

export function SettingsFeed() {
  const { data } = useLiveQuery(settingsQuery);
  useEffect(() => {
    useSettingsStore.setState({ map: new Map((data ?? []).map((r) => [r.key, r.value])) });
  }, [data]);
  return null;
}

/** Live map of every setting, so screens can read several without extra queries. */
export function useSettings(): Map<string, string> {
  return useSettingsStore((s) => s.map);
}

export async function deleteSetting(key: string) {
  await db.delete(settings).where(eq(settings.key, key));
}

/** Removes every row whose key `match` picks — a whole page's read ticks at once. */
export async function deleteSettingsWhere(match: (key: string) => boolean): Promise<void> {
  const keys = [...(await getAllSettings()).keys()].filter(match);
  for (const batch of chunk(keys)) await db.delete(settings).where(inArray(settings.key, batch));
}
