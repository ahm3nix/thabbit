import { SURAHS } from '../mushafNav';
import {
  bookByName,
  byBookOrder,
  foldArabic,
  foldLatin,
  foldText,
  otherScript,
  parseHadithQuery,
  queryFamily,
  parseQuranQuery,
  searchQuran,
  type QuranIndex,
} from '../search';

const CASES: { kind: 'arabic' | 'latin'; in: string; out: string }[] = require('../../../scripts/searchfold-cases.json');
const INDEX: QuranIndex = require('../../quran/gen/search.json');

describe('the fold agrees with the build scripts', () => {
  it.each(CASES)('$kind: $in', (c) => {
    expect(c.kind === 'arabic' ? foldArabic(c.in) : foldLatin(c.in)).toBe(c.out);
  });
});

describe('parseQuranQuery', () => {
  const p = (q: string) => parseQuranQuery(q, SURAHS);
  it('reads an ayah reference in every way it is typed', () => {
    expect(p('2:255')).toEqual({ kind: 'ayah', surah: 2, ayah: 255 });
    expect(p('2 255')).toEqual({ kind: 'ayah', surah: 2, ayah: 255 });
    expect(p('٢:٢٥٥')).toEqual({ kind: 'ayah', surah: 2, ayah: 255 });
    expect(p('Al-Baqarah 255')).toEqual({ kind: 'ayah', surah: 2, ayah: 255 });
    expect(p('baqarah 255')).toEqual({ kind: 'ayah', surah: 2, ayah: 255 });
    expect(p('البقرة 255')).toEqual({ kind: 'ayah', surah: 2, ayah: 255 });
  });
  it('reads pages, surahs and bare numbers', () => {
    expect(p('page 300')).toEqual({ kind: 'page', page: 300 });
    expect(p('صفحہ 300')).toEqual({ kind: 'page', page: 300 });
    expect(p('18')).toEqual({ kind: 'number', n: 18 });
    expect(p('kahf')).toEqual({ kind: 'text', raw: 'kahf', family: 'latin', tokens: ['kahf'], surah: 18 });
    expect(p('  ')).toEqual({ kind: 'empty' });
  });
  it('treats anything else as words, in their script', () => {
    expect(p('الحى القيوم')).toEqual({ kind: 'text', raw: 'الحى القيوم', family: 'arabic', tokens: ['الحي', 'القيوم'] });
    expect(p('The Throne!')).toEqual({ kind: 'text', raw: 'The Throne!', family: 'latin', tokens: ['the', 'throne'] });
  });
  it('searches a word that is also a surah name, and offers the surah beside it', () => {
    const q = p('انسان');
    expect(q).toMatchObject({ kind: 'text', surah: 76 });
    if (q.kind !== 'text') throw new Error();
    expect(searchQuran(INDEX, q).total).toBeGreaterThan(100);
  });
});

describe('searchQuran over the bundled index', () => {
  it('finds Ayat al-Kursi by its words, unvoweled, on an Urdu keyboard too', () => {
    const r = searchQuran(INDEX, { raw: 'الحی القیوم', family: 'arabic' });
    expect(r.hits[0]).toMatchObject({ surah: 2, ayah: 255, exact: true });
    expect(r.hits.map((h) => `${h.surah}:${h.ayah}`)).toEqual(['2:255', '3:2']);
    // 20:111 says «للحي القيوم»: fewer letters find it too.
    expect(searchQuran(INDEX, { raw: 'حي القيوم', family: 'arabic' }).hits.map((h) => `${h.surah}:${h.ayah}`)).toContain('20:111');
  });
  it('finds English words, every one of them', () => {
    const r = searchQuran(INDEX, { raw: 'kursi', family: 'latin' });
    expect(r.hits.map((h) => `${h.surah}:${h.ayah}`)).toContain('2:255');
    expect(searchQuran(INDEX, { raw: 'kursi zzzz', family: 'latin' }).total).toBe(0);
  });
  it('gives every hit, not the first 60', () => {
    expect(searchQuran(INDEX, { raw: 'allah', family: 'latin' }).hits.length).toBeGreaterThan(1000);
  });
  it('searches a downloaded translation folded its own way', () => {
    const texts = Array<string>(6236).fill('');
    texts[0] = foldText('Во имя Аллаха, Милостивого, Милосердного!');
    const extra = [{ id: 'rus-test', family: 'other' as const, texts }];
    const r = searchQuran(INDEX, { raw: 'милостивого', family: queryFamily('милостивого') }, extra);
    expect(r.hits).toEqual([{ surah: 1, ayah: 1, field: 'rus-test', exact: true }]);
  });
  it('holds every ayah', () => {
    expect(INDEX.counts.reduce((a, b) => a + b, 0)).toBe(6236);
  });
});

describe('hadith queries', () => {
  it('reads a book and a number', () => {
    expect(parseHadithQuery('bukhari 1')).toEqual({ kind: 'number', book: 'bukhari', num: '1' });
    expect(parseHadithQuery('بخاری ١')).toEqual({ kind: 'number', book: 'bukhari', num: '1' });
    expect(parseHadithQuery('Muslim #2564')).toEqual({ kind: 'number', book: 'muslim', num: '2564' });
    expect(parseHadithQuery('402.2')).toEqual({ kind: 'number', book: null, num: '402.2' });
  });
  it('searches a book name as a word too, offering the book as a filter', () => {
    expect(parseHadithQuery('muslim mercy')).toEqual({
      kind: 'text',
      raw: 'muslim mercy',
      family: 'latin',
      tokens: ['muslim', 'mercy'],
      only: { book: 'muslim', rest: 'mercy' },
    });
    expect(parseHadithQuery('انما الاعمال')).toMatchObject({ kind: 'text', family: 'arabic' });
    expect(parseHadithQuery('انما الاعمال')).not.toHaveProperty('only');
    expect(bookByName('Abu Dawood')).toBe('abudawud');
  });
  it('orders hits as the books are listed, then by each book', () => {
    const hits = [
      { book: 'muslim' as const, ord: 3 },
      { book: 'bukhari' as const, ord: 9 },
      { book: 'nawawi' as const, ord: 4 },
      { book: 'bukhari' as const, ord: 2 },
    ];
    expect(byBookOrder(hits, ['nawawi', 'bukhari', 'muslim'])).toEqual([hits[2], hits[3], hits[1], hits[0]]);
  });
});

describe('other scripts', () => {
  it('keeps the letters of every script and drops only Latin accents', () => {
    expect(foldText('বিসমিল্লাহ')).toBe('বিসমিল্লাহ'.normalize('NFKD'));
    expect(foldText('Милосердного!')).toBe('милосердного');
    expect(foldText('Miséricordieux, Ça')).toBe('misericordieux ca');
  });
  it('says which script a query is in, when it is neither Arabic nor Latin', () => {
    expect(otherScript('রহমত')).toBe('bengali');
    expect(otherScript('милость')).toBe('cyrillic');
    expect(otherScript('mercy')).toBeNull();
    expect(otherScript('رحمت')).toBeNull();
    expect(queryFamily('রহমত')).toBe('other');
    expect(queryFamily('çocuk')).toBe('latin');
  });
});
