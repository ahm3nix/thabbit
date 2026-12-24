import { isSafePackId, type QuranPack } from './langPacks';

/**
 * QuranEnc.com's catalogue and rows, as the public build's downloads use them.
 * Its terms forbid changing the text and ask for the source and version to be
 * named, so footnotes stay with their ayah and the version sits beside the name.
 */
export const QURAN_ENC_API = 'https://quranenc.com/api/v1';

export type QuranEncEntry = { key: string; direction: string; language_iso_code: string; version: string; title: string };
export type QuranEncRow = { sura: string; aya: string; translation: string; footnotes?: string | null };

/** "French Translation - Rachid Maach" → language and translator. */
export function parseQuranEncTitle(title: string): { language: string; author: string } {
  const [head, ...rest] = title.split(' - ');
  const language = head.replace(/\s+translation\b.*$/i, '').trim() || head;
  return { language, author: rest.join(' - ').trim() || head };
}

/** As `quranCatalogue`: language → its translations, alphabetically. English and Urdu are offered too. */
export function quranEncCatalogue(raw: readonly QuranEncEntry[]): { language: string; packs: QuranPack[] }[] {
  const by = new Map<string, QuranPack[]>();
  for (const e of raw) {
    if (!isSafePackId(e?.key)) continue;
    const { language, author } = parseQuranEncTitle(e.title);
    const list = by.get(language) ?? [];
    list.push({ id: e.key, language, author, rtl: e.direction === 'rtl', version: e.version });
    by.set(language, list);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([language, packs]) => ({ language, packs: packs.sort((a, b) => a.author.localeCompare(b.author)) }));
}

/** An ayah's text with its footnotes under it: nothing the source wrote is left out. */
export function quranEncText(row: QuranEncRow): string {
  const notes = row.footnotes?.trim();
  return notes ? `${row.translation}\n${notes}` : row.translation;
}
