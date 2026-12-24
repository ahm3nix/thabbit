/** Word by word: the ayah cut into words, each with its meaning. Data: scripts/build-words.py. */

export type WordLang = 'en' | 'ur';

/** Per ayah, one meaning per word; `null` is a word read together with the next. */
export type SurahWords = Record<WordLang, (string | null)[][]>;

export type Word = { ar: string; en: string; ur: string };

/** Setting: '1' when the meanings are shown under the words. */
export const WORDS_KEY = 'quran_words';

const LETTER = /[\u0621-\u064a\u0671]/;

/** The words of an ayah as printed. A mark standing alone stays with its neighbour. */
export function splitWords(ar: string): string[] {
  const out: string[] = [];
  let lead = '';
  for (const part of ar.split(/\s+/).filter(Boolean)) {
    if (LETTER.test(part)) {
      out.push(lead + part);
      lead = '';
    } else if (out.length) out[out.length - 1] += ` ${part}`;
    else lead += `${part} `;
  }
  return out;
}

/** The ayah's words with their meanings, or undefined when the two do not line up. */
export function wordsOf(ar: string, data: SurahWords | undefined, ayah: number): Word[] | undefined {
  const en = data?.en[ayah - 1];
  const ur = data?.ur[ayah - 1];
  const parts = splitWords(ar);
  if (!en || !ur || en.length !== parts.length || ur.length !== parts.length) return undefined;
  const out: Word[] = [];
  let held = '';
  parts.forEach((p, i) => {
    if (en[i] === null) held += `${p} `;
    else {
      out.push({ ar: held + p, en: en[i] ?? '', ur: ur[i] ?? '' });
      held = '';
    }
  });
  return out;
}

/** The meanings follow the translations switched on; with neither on, the app's language. */
export function wordLangs(shown: readonly string[], ui: string): WordLang[] {
  const picked = (['en', 'ur'] as const).filter((l) => shown.includes(l));
  return picked.length ? picked : [ui === 'ur' ? 'ur' : 'en'];
}
