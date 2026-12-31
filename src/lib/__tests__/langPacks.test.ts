import { IS_PUBLIC_EDITION } from '@/mushaf/edition';

import {
  hadithCatalogue,
  isSafePackId,
  parseInstalled,
  quranCatalogue,
  quranPackLabel,
  splitHadith,
  straightenMuslim,
  type SlidRun,
  splitQuran,
  withHadith,
  withoutQuran,
  withQuran,
} from '../langPacks';
import { parseHadithLangs, serializeHadithLangs, toggleHadithLang } from '../hadith';
import { parseTranslation, serializeTranslation, shownTranslations, toggleTranslation, translationsOnly } from '../translation';

const AYAHS = [7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6];
const wholeQuran = () => ({
  quran: AYAHS.flatMap((n, i) => Array.from({ length: n }, (_, v) => ({ chapter: i + 1, verse: v + 1, text: `${i + 1}:${v + 1}` }))),
});

describe('downloaded Qur’an translations', () => {
  it('cuts an edition into one list per surah', () => {
    const out = splitQuran(wholeQuran());
    expect(out.size).toBe(114);
    expect(out.get(2)![254]).toBe('2:255');
    expect(out.get(114)).toHaveLength(6);
  });

  it('refuses an edition with an ayah missing, which would shift every one after it', () => {
    const q = wholeQuran();
    q.quran.splice(10, 1);
    expect(() => splitQuran(q)).toThrow(/6236/);
  });

  it('refuses an edition of the right length whose ayahs are not the right ones', () => {
    // 2:5 gone and 1:1 there twice: still 6236 rows.
    const twice = wholeQuran();
    twice.quran.splice(11, 1, { chapter: 1, verse: 1, text: 'again' });
    expect(() => splitQuran(twice)).toThrow('surah 2 has a gap');
    const beyond = wholeQuran();
    beyond.quran[0] = { chapter: 1, verse: 900000000, text: 'x' };
    expect(() => splitQuran(beyond)).toThrow('bad ayah 1:900000000');
  });

  it('lists languages without the three the app already has', () => {
    const cat = quranCatalogue({
      a: { name: 'ben-muhiuddinkhan', author: 'Muhiuddin Khan', language: 'Bengali', direction: 'ltr' },
      b: { name: 'eng-sahih', author: 'Saheeh', language: 'English', direction: 'ltr' },
      c: { name: 'fas-ayati', author: 'Ayati', language: 'Persian', direction: 'rtl' },
    });
    expect(cat.map((l) => l.language)).toEqual(['Bengali', 'Persian']);
    expect(cat[1].packs[0].rtl).toBe(true);
  });

  it('names a chip by language, and by translator only when two share one', () => {
    const a = { id: 'tur-a', language: 'Turkish', author: 'A', rtl: false };
    const b = { id: 'tur-b', language: 'Turkish', author: 'B', rtl: false };
    expect(quranPackLabel(a, [a])).toBe('Turkish');
    expect(quranPackLabel(a, [a, b])).toBe('Turkish · A');
  });

  it('keeps downloaded picks beside the bundled ones', () => {
    const picked = parseTranslation('ayah,en,x:ben-muhiuddinkhan', 'en');
    expect(picked).toEqual(['ayah', 'en', 'x:ben-muhiuddinkhan']);
    expect(shownTranslations(picked)).toEqual(['en', 'x:ben-muhiuddinkhan']);
    expect(translationsOnly(['ayah', 'x:fas-ayati'], 'ur')).toEqual(['x:fas-ayati']);
    const next = toggleTranslation(picked, 'ur')!;
    expect(serializeTranslation(next)).toBe('ayah,en,ur,x:ben-muhiuddinkhan');
    expect(toggleTranslation(['x:ben-muhiuddinkhan'], 'x:ben-muhiuddinkhan')).toBeNull();
  });
});

describe('downloaded hadith languages', () => {
  it('lists each language with the books it has, leaving out variants', () => {
    const raw = {
      bukhari: { collection: [
        { name: 'ben-bukhari', book: 'bukhari', language: 'Bengali', direction: 'ltr' },
        { name: 'urd-bukhari', book: 'bukhari', language: 'Urdu', direction: 'rtl' },
      ] },
      nawawi: { collection: [
        { name: 'ben-nawawi', book: 'nawawi', language: 'Bengali', direction: 'ltr' },
        { name: 'ara-nawawi1', book: 'nawawi', language: 'Arabic', direction: 'rtl' },
      ] },
    };
    expect(hadithCatalogue(raw)).toEqual([{ code: 'ben', language: 'Bengali', books: ['bukhari', 'nawawi'], rtl: false }]);
  });

  it('files each hadith under the bundled book’s chapter, and drops numbers the book does not have', () => {
    const chapters = new Map([['1', 1], ['402.2', 8]]);
    const out = splitHadith(
      { hadiths: [{ hadithnumber: 1, text: 'one' }, { hadithnumber: 402.2, text: 'two' }, { hadithnumber: 9999, text: 'x' }, { hadithnumber: 2, text: '' }] },
      (n) => chapters.get(n),
    );
    expect([...out.entries()]).toEqual([[1, { '1': 'one' }], [8, { '402.2': 'two' }]]);
  });

  it('puts Muslim texts back at their own numbers only where the language slid with the source', () => {
    const runs: SlidRun[] = [
      { blank: ['4'], from: { '1': [], '2': ['1'], '3': ['2'], '4': ['3'] } },
      { blank: [], from: { '7': ['8'], '8': ['7'] } },
    ];
    const m = (o: Record<string, string>) => new Map(Object.entries(o));
    const slid = straightenMuslim(m({ '1': 'a', '2': 'b', '3': 'c', '7': 'x', '8': 'y' }), runs);
    expect(Object.fromEntries(slid)).toEqual({ '2': 'a', '3': 'b', '4': 'c', '7': 'y', '8': 'x' });
    const right = { '1': 'a', '2': 'b', '3': 'c', '4': 'd', '7': 'x', '8': 'y' };
    expect(Object.fromEntries(straightenMuslim(m(right), runs))).toEqual(right);
  });

  // The public build has no bundled hadith languages until its own are finished.
  (IS_PUBLIC_EDITION ? it.skip : it)('keeps a downloaded language in the hadith’s own choice', () => {
    const picked = parseHadithLangs('ur,x:ben', 'en');
    expect(picked).toEqual(['ur', 'x:ben']);
    expect(serializeHadithLangs(toggleHadithLang(picked, 'en'))).toBe('en,ur,x:ben');
    expect(serializeHadithLangs(toggleHadithLang(picked, 'x:ben'))).toBe('ur');
  });
});

describe('the installed record', () => {
  it('reads nothing from a bad row, and adds and removes by id', () => {
    expect(parseInstalled('not json')).toEqual({ quran: [], hadith: [] });
    const p = { id: 'ben-x', language: 'Bengali', author: 'X', rtl: false };
    const once = withQuran(withQuran(parseInstalled(undefined), p), p);
    expect(once.quran).toHaveLength(1);
    expect(withoutQuran(once, 'ben-x').quran).toHaveLength(0);
    const h = withHadith(once, { code: 'tur', language: 'Turkish', books: ['bukhari'], rtl: false });
    expect(parseInstalled(JSON.stringify(h)).hadith[0].code).toBe('tur');
  });
});

describe('pack ids that would become a folder path', () => {
  const BAD = ['../../SQLite', 'a/b', '..', '', 'x'.repeat(100)];
  const GOOD = ['ben-muhiuddinkhan', 'french_montada'];
  const edition = (name: string) => ({ name, author: 'A', language: 'Bengali', direction: 'ltr' });

  it('are left out of the catalogue', () => {
    const raw = Object.fromEntries([...BAD, ...GOOD].map((n, i) => [`e${i}`, edition(n)]));
    const ids = quranCatalogue(raw).flatMap((l) => l.packs.map((p) => p.id));
    expect(ids.sort()).toEqual([...GOOD].sort());
  });

  it('are dropped from the installed record, as are hadith codes that are not three letters', () => {
    const value = JSON.stringify({
      quran: [...BAD, ...GOOD].map((id) => ({ id, language: 'Bengali', author: 'A', rtl: false })),
      hadith: ['ben', '../x', 'BEN', 'bengali'].map((code) => ({ code, language: 'Bengali', books: [], rtl: false })),
    });
    const i = parseInstalled(value);
    expect(i.quran.map((p) => p.id)).toEqual(GOOD);
    expect(i.hadith.map((p) => p.code)).toEqual(['ben']);
  });

  it('is a plain name only', () => {
    for (const id of BAD) expect(isSafePackId(id)).toBe(false);
    for (const id of GOOD) expect(isSafePackId(id)).toBe(true);
    expect(isSafePackId(undefined)).toBe(false);
  });
});
