import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { surahText } from '@/quran/gen';
import { HAS_WORDS, surahWords } from '@/quran/words';

import { splitWords, wordLangs, wordsOf } from '../words';

describe('word by word', () => {
  it('keeps a lone mark with its neighbour', () => {
    expect(splitWords('۞ قُلْ هُوَ ۖ ٱللَّهُ')).toEqual(['۞ قُلْ', 'هُوَ ۖ', 'ٱللَّهُ']);
  });

  it('joins a word read with the next', () => {
    const data = { en: [[null, 'after', 'he heard it']], ur: [[null, 'بعد', 'سنا']] };
    expect(wordsOf('بَعْدَ مَا سَمِعَهُۥ', data, 1)?.map((w) => w.ar)).toEqual(['بَعْدَ مَا', 'سَمِعَهُۥ']);
    expect(wordsOf('بَعْدَ مَا', data, 1)).toBeUndefined();
  });

  it('follows the translations switched on', () => {
    expect(wordLangs(['ar', 'ur', 'en'], 'en')).toEqual(['en', 'ur']);
    expect(wordLangs(['ar'], 'ur')).toEqual(['ur']);
    expect(wordLangs([], 'ar')).toEqual(['en']);
  });

  it('has a meaning for every word, in both apps', () => {
    expect(HAS_WORDS).toBe(true);
    for (let s = 1; s <= 114; s++) {
      const text = surahText(s)!.ar;
      const data = surahWords(s);
      text.forEach((ar, i) => {
        const words = wordsOf(ar, data, i + 1);
        expect([s, i + 1, words !== undefined && words.every((w) => w.en.length > 0 && (!IS_PUBLIC_EDITION || w.ur.length > 0))]).toEqual([s, i + 1, true]);
        expect(words!.map((w) => w.ar).join(' ')).toBe(ar.trim());
      });
    }
  });
});
