import data from './corrections.gen.json';

/** One typing mistake in a text the app may not change: as it stands, and as it should be. */
export type Correction = { old: string; right: string };

type Data = {
  tafsir: Record<string, Record<string, [number, string, string][]>>;
  hadeeth: Record<string, [lang: string, copies: string, old: string, right: string][]>;
};
const all = data as unknown as Data;

/** For the entry covering ayahs `from` to `to`. Ids are the public build's (QuranEnc) tafsirs. */
export function tafsirCorrections(id: number, surah: number, from: number, to: number): Correction[] {
  return (all.tafsir[id]?.[surah] ?? [])
    .filter(([ayah]) => ayah >= from && ayah <= to)
    .map(([, old, right]) => ({ old, right }));
}

/**
 * For one HadeethEnc hadith, as its page shows it in `lang`: that language's own, and those in the
 * hadith's Arabic, which is on the page in every language. The Arabic comes with the English or the
 * Urdu copy, and the two are not always the same.
 */
export function hadeethCorrections(id: number, lang: string): Correction[] {
  const copy = lang === 'ur' ? 'ur' : 'en';
  return (all.hadeeth[id] ?? [])
    .filter(([l, copies]) => copies.includes(copy) && (l === lang || l === 'ar*'))
    .map(([, , old, right]) => ({ old, right }));
}
