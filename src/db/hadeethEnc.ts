import { useEffect, useState } from 'react';

import type { Lang } from '@/lib/i18n';

import { hadithDb } from './hadithBooks';

/**
 * HadeethEnc.com's collection, bundled in the public database. Its terms allow
 * republishing unchanged and named, so every field it sends is shown as sent. The
 * personal build's database has no such table, and nothing there links here.
 */
export type HadeethCategory = { id: number; title: Record<Lang, string>; count: number };

export type HadeethListItem = { id: number; title: string };

export type HadeethRow = {
  id: string;
  title: string;
  hadeeth: string;
  attribution: string;
  grade: string;
  explanation: string;
  hints: string[];
  words_meanings?: { word: string; meaning: string }[];
  reference?: string;
  hadeeth_ar: string;
  attribution_ar: string;
  grade_ar: string;
  explanation_ar: string;
  hints_ar: string[];
  words_meanings_ar?: { word: string; meaning: string }[];
  reference_ar?: string;
};

/** Urdu in Urdu, and English otherwise: Arabic readers get the Arabic fields of either. */
export const collectionLang = (lang: Lang): 'en' | 'ur' => (lang === 'ur' ? 'ur' : 'en');

export async function hadeethCategories(): Promise<HadeethCategory[]> {
  const db = await hadithDb();
  const rows = await db.getAllAsync<{ id: number; title: string; count: number }>(
    'SELECT c.id, c.title, count(*) AS count FROM hadeeth_cat c JOIN hadeeth_in i ON i.cat = c.id GROUP BY c.id ORDER BY c.id',
  );
  return rows.map((r) => ({ ...r, title: JSON.parse(r.title) as Record<Lang, string> }));
}

export async function hadeethInCategory(cat: number, lang: Lang): Promise<HadeethListItem[]> {
  const db = await hadithDb();
  return db.getAllAsync<HadeethListItem>(
    // English where a hadith has no Urdu yet: 108 of them, at the last fetch.
    `SELECT i.id, coalesce(u.title, e.title) AS title FROM hadeeth_in i
     JOIN hadeeth_text e ON e.id = i.id AND e.lang = 'en'
     LEFT JOIN hadeeth_text u ON u.id = i.id AND u.lang = ?
     WHERE i.cat = ? ORDER BY i.ord`,
    collectionLang(lang),
    cat,
  );
}

export async function hadeethById(id: number, lang: Lang): Promise<HadeethRow | null> {
  const db = await hadithDb();
  const row =
    (await db.getFirstAsync<{ body: string }>('SELECT body FROM hadeeth_text WHERE id = ? AND lang = ?', id, collectionLang(lang))) ??
    (await db.getFirstAsync<{ body: string }>("SELECT body FROM hadeeth_text WHERE id = ? AND lang = 'en'", id));
  return row ? (JSON.parse(row.body) as HadeethRow) : null;
}

/** A read of the collection, with what it needs to show while waiting. */
export function useCollection<T>(read: () => Promise<T>, key: string): { data: T | undefined; failed: boolean } {
  const [state, setState] = useState<{ key: string; data?: T; failed: boolean }>({ key, failed: false });
  useEffect(() => {
    let live = true;
    read().then(
      (data) => live && setState({ key, data, failed: false }),
      () => live && setState({ key, failed: true }),
    );
    return () => {
      live = false;
    };
    // `key` stands for what `read` closes over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? { data: state.data, failed: state.failed } : { data: undefined, failed: false };
}
