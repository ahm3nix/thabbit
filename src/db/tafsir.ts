import { useCallback, useEffect, useState } from 'react';

import { parseTafsir, type Block } from '@/lib/tafsirHtml';

import { hadithDb } from './hadithBooks';

/**
 * The public build's tafsirs: bundled in its database by `scripts/build-public-db.py`,
 * so they work offline from the first open and nothing is fetched from Quran.com.
 */
export type TafsirGroup = { from: number; to: number; blocks: Block[] };

export type TafsirState =
  | { status: 'loading' }
  | { status: 'ready'; groups: TafsirGroup[] }
  | { status: 'failed' };

type Saved = { from: number; to: number; html: string };

async function read(id: number, surah: number): Promise<TafsirGroup[]> {
  const db = await hadithDb();
  const row = await db.getFirstAsync<{ groups: string }>('SELECT groups FROM tafsir WHERE id = ? AND surah = ?', id, surah);
  if (!row) throw new Error('that tafsir is not in this build');
  return (JSON.parse(row.groups) as Saved[]).map((g) => ({ from: g.from, to: g.to, blocks: parseTafsir(g.html) }));
}

export function groupFor(groups: TafsirGroup[], ayah: number): TafsirGroup | undefined {
  return groups.find((g) => ayah >= g.from && ayah <= g.to);
}

export function useTafsir(id: number, surah: number): TafsirState & { retry: () => void } {
  const [state, setState] = useState<TafsirState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    read(id, surah).then(
      (groups) => live && setState({ status: 'ready', groups }),
      () => live && setState({ status: 'failed' }),
    );
    return () => {
      live = false;
    };
  }, [id, surah, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}

/** Nothing is downloaded, so there is nothing to measure or clear. */
export function tafsirStorageBytes(): number {
  return 0;
}

export function clearTafsir() {}
