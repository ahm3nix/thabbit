import { QURAN_ENC_API, quranEncCatalogue, quranEncText, type QuranEncEntry, type QuranEncRow } from '@/lib/quranEnc';
import { fetchJson } from '@/lib/fetchJson';
import { splitQuran, type HadithPack, type PackBook, type QuranPack } from '@/lib/langPacks';

/**
 * The public build's downloads: QuranEnc.com, which publishes terms allowing its
 * translations to be republished unchanged, named, with their version, and kept up
 * to date. Hadith languages are its sister site's own collection, not per-book packs.
 */
export async function fetchPackCatalogue(): Promise<{
  quran: { language: string; packs: QuranPack[] }[];
  hadith: HadithPack[];
}> {
  const { translations } = (await fetchJson(`${QURAN_ENC_API}/translations/list`)) as { translations: QuranEncEntry[] };
  return { quran: quranEncCatalogue(translations), hadith: [] };
}

export async function fetchQuranSurahs(
  pack: QuranPack,
  onProgress?: (done: number, total: number) => void,
): Promise<Map<number, string[]>> {
  const quran: { chapter: number; verse: number; text: string }[] = [];
  for (let s = 1; s <= 114; s++) {
    const { result } = (await fetchJson(`${QURAN_ENC_API}/translation/sura/${pack.id}/${s}`)) as { result: QuranEncRow[] };
    for (const row of result) quran.push({ chapter: Number(row.sura), verse: Number(row.aya), text: quranEncText(row) });
    onProgress?.(s, 114);
  }
  return splitQuran({ quran });
}

export async function fetchHadithBook(_code: string, _book: PackBook): Promise<unknown> {
  throw new Error('the public build has no per-book hadith downloads');
}
