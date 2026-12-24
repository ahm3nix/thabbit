import { IS_PUBLIC_EDITION } from '@/mushaf/edition';
import { surahText } from '@/quran/gen';

import { bookHasBundledLangs, bookText, chaptersOf, DB_BOOKS, defaultHadithLangs, hadithTitle } from '../hadith';
import { subjects } from '../subjects';
import { TAFSIR_DEFAULT, tafsirFor, TAFSIRS } from '../translation';

// Run by `npm run test:public`; under the personal build there is nothing to hold.
const onPublic = IS_PUBLIC_EDITION ? describe : describe.skip;

onPublic('the public edition carries only what it may', () => {
  it('has Jalandhry as its Urdu and keeps the rest of the text', () => {
    expect(surahText(112)?.ur[1]).toBe('معبود برحق جو بےنیاز ہے');
    expect(surahText(1)?.ur[1]).toContain('سب طرح کی تعریف');
    expect(surahText(112)?.ar).toHaveLength(4);
  });

  it('has its own translation of an-Nawawi', () => {
    const all = bookText('nawawi');
    expect(all).toHaveLength(42);
    for (const h of all) {
      expect(h.ar.length).toBeGreaterThan(0);
      expect(h.en.length).toBeGreaterThan(0);
      expect(h.ur.length).toBeGreaterThan(0);
      expect(hadithTitle(h, 'en')).toBe(h.title.en);
      expect(hadithTitle(h, 'ur')).toBe(h.title.ur);
    }
    expect(defaultHadithLangs('en')).toEqual(['en']);
    expect(defaultHadithLangs('ur')).toEqual(['ur']);
    expect(bookHasBundledLangs('nawawi')).toBe(true);
  });

  it('shows English and Urdu only for books that have them', () => {
    const index = require('@/hadith/books.gen.json') as { books: Record<string, { translated?: boolean }> };
    for (const book of DB_BOOKS) expect(bookHasBundledLangs(book)).toBe(index.books[book].translated === true);
  });

  it('names every chapter in all three languages', () => {
    let n = 0;
    for (const book of DB_BOOKS) {
      for (const c of chaptersOf(book)) {
        if (c.ch === -1) continue;
        n++;
        expect([c.name, c.nameAr, c.nameUr].every(Boolean)).toBe(true);
      }
    }
    expect(n).toBe(396);
  });

  it('has only the two free science sources in Subjects', () => {
    // The site says "No copyrights"; the booklet prints an open licence (page 3).
    expect(subjects().sections.map((s) => s.source)).toEqual([
      'https://www.miracles-of-quran.com/',
      'https://archive.org/details/TheQuranModernScienceEnglish_201307',
    ]);
  });

  it('offers a tafsir in every language, none from Quran.com', () => {
    expect(TAFSIRS.every((t) => t.source)).toBe(true);
    expect(tafsirFor('en', undefined)).toBe(TAFSIR_DEFAULT.en);
    expect(tafsirFor('ur', undefined)).toBe(4);
    expect(tafsirFor('ar', '1')).toBe(1);
  });
});
