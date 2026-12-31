import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

import migrations from '../../drizzle/migrations';

import { db } from './client';
import { isOnboarded, markOnboarded } from './onboarding';
import { placeFromLines } from './credit';
import { coarsenSavedPlace } from './prayer';
import { repairStrandedBookmarks } from './reset';
import { clearSeededDefaults } from './seed';
import { snapshotBeforeMigrations } from './snapshot';

type State = {
  ready: boolean;
  error: Error | null;
  /** Resolved during boot, so nothing has to guess and redirect twice. */
  onboarded: boolean;
  /** Called when onboarding finishes, so the redirect lets go without a restart. */
  setOnboarded: () => void;
};

/**
 * Takes the pre-migration snapshot, then migrates — in that order, once.
 *
 * This replaces drizzle's `useMigrations`, which is a thin hook around the same
 * `migrate` call and gives no way to put anything in front of it. The ordering
 * is the entire point: a copy taken after a migration has run is a copy of the
 * damage. See `src/db/snapshot.ts` for why the app takes one at all.
 *
 * The returned shape is deliberately `useMigrations`' own `{ success, error }`,
 * so the rest of this file did not have to change.
 *
 * **A failed snapshot must never stop a migration.** `snapshotBeforeMigrations`
 * resolves rather than throwing for exactly this reason, and it is awaited
 * without its result being consulted: the app has to start on a phone with no
 * free space just as much as on one with plenty.
 */
function useSnapshotThenMigrate(): { success: boolean; error: Error | undefined } {
  const [result, setResult] = useState<{ success: boolean; error: Error | undefined }>({
    success: false,
    error: undefined,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await snapshotBeforeMigrations(migrations.journal.entries.length);
      await migrate(db, migrations);
      if (!cancelled) setResult({ success: true, error: undefined });
    })().catch((e: unknown) => {
      if (!cancelled) {
        setResult({ success: false, error: e instanceof Error ? e : new Error(String(e)) });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return result;
}

/**
 * Runs migrations, clears the retired default categories, then resolves
 * whether the user has been through onboarding. Screens must not query
 * before this reports ready, or they'd hit tables that don't exist yet.
 */
export function useDatabase(): State {
  const { success, error } = useSnapshotThenMigrate();
  const [state, setState] = useState<{ done: boolean; onboarded: boolean }>({
    done: false,
    onboarded: false,
  });
  const [seedError, setSeedError] = useState<Error | null>(null);

  useEffect(() => {
    if (!success || state.done) return;
    let cancelled = false;
    (async () => {
      await clearSeededDefaults();
      // A repair, not a requirement: a failure here must not keep the app shut.
      await placeFromLines().catch(() => undefined);
      await repairStrandedBookmarks().catch(() => undefined);
      await coarsenSavedPlace().catch(() => undefined);
      const onboarded = await isOnboarded();
      if (!cancelled) setState({ done: true, onboarded });
    })().catch((e: unknown) => {
      if (!cancelled) setSeedError(e instanceof Error ? e : new Error(String(e)));
    });
    return () => {
      cancelled = true;
    };
  }, [success, state.done]);

  const setOnboarded = useCallback(() => {
    setState((s) => (s.onboarded ? s : { ...s, onboarded: true }));
  }, []);

  return {
    ready: success && state.done,
    error: error ?? seedError,
    onboarded: state.onboarded,
    setOnboarded,
  };
}

const BootContext = createContext<{ onboarded: boolean; setOnboarded: () => void }>({
  onboarded: true,
  setOnboarded: () => {},
});

export const BootProvider = BootContext.Provider;

export function useOnboarded(): boolean {
  return useContext(BootContext).onboarded;
}

/**
 * Finishes onboarding: writes the flag, *then* flips the boot state that the
 * redirect reads.
 *
 * Both halves are required. Writing to SQLite alone left `onboarded` false —
 * the boot snapshot is taken once and nothing re-read it — so Done and Skip for
 * now both bounced straight back to onboarding, and only killing the app
 * escaped. A `useLiveQuery` cannot fix this either: `router.replace('/')`
 * renders Today immediately and its `<Redirect>` decides synchronously, before
 * any query has delivered a row. The decision has to already be in React state
 * by the time we navigate, which is why this awaits the write and sets state
 * before the caller routes anywhere.
 */
export function useFinishOnboarding(): () => Promise<void> {
  const { setOnboarded } = useContext(BootContext);
  return useCallback(async () => {
    await markOnboarded();
    setOnboarded();
  }, [setOnboarded]);
}
