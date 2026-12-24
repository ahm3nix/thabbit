import { SESSION_KEYS, SESSIONS } from '../duaContent';
import { dbNum, parseSourceRefs } from '../sourceRefs';

describe('parseSourceRefs', () => {
  it('finds an ayah and a hadith, keeping the separator as text', () => {
    expect(parseSourceRefs('21:87 · Tirmidhi 3505')).toEqual([
      { kind: 'ayah', text: '21:87', surah: 21, ayah: 87, to: 87 },
      { kind: 'text', text: ' · ' },
      { kind: 'hadith', text: 'Tirmidhi 3505', book: 'tirmidhi', printed: '3505', num: '3505' },
    ]);
  });

  it('keeps a grade in brackets as text', () => {
    const segs = parseSourceRefs('Abū Dāwūd 5082 (ḥasan)');
    expect(segs[0]).toMatchObject({ kind: 'hadith', book: 'abudawud', num: '5082' });
    expect(segs[1]).toEqual({ kind: 'text', text: ' (ḥasan)' });
  });

  it('gives each reference in a list its own link', () => {
    const books = parseSourceRefs("Abu Dawud 1495 · Tirmidhi 3544 · an-Nasa'i 1300 · Ibn Majah 3858")
      .filter((s) => s.kind === 'hadith')
      .map((s) => (s.kind === 'hadith' ? s.book : ''));
    expect(books).toEqual(['abudawud', 'tirmidhi', 'nasai', 'ibnmajah']);
  });

  it("files Muslim by the app's numbering, not the printed one", () => {
    expect(dbNum('muslim', '2186')).toBe('5700');
    expect(dbNum('muslim', '2708')).toBe('6878');
    expect(dbNum('bukhari', '3371')).toBe('3371');
  });

  it('opens the narration the content means where a number is split', () => {
    expect(dbNum('tirmidhi', '3604')).toBe('3604.02');
  });

  it('leaves a book the app does not carry as text', () => {
    expect(parseSourceRefs('Musnad Aḥmad 17422')).toEqual([{ kind: 'text', text: 'Musnad Aḥmad 17422' }]);
  });

  it('reads the Arabic and Urdu notes, which name the books in their own script', () => {
    expect(parseSourceRefs('اللفظ: مسلم 2708 (بلا عدد)')[1]).toMatchObject({ kind: 'hadith', book: 'muslim', num: '6878' });
    expect(parseSourceRefs('(ابن ماجہ 3509، صحیح)')[1]).toMatchObject({ kind: 'hadith', book: 'ibnmajah', num: '3509' });
    expect(parseSourceRefs('البخاري 3371')[0]).toMatchObject({ kind: 'hadith', book: 'bukhari' });
  });

  it('reads a range of ayahs', () => {
    expect(parseSourceRefs('2:255–257')[0]).toMatchObject({ kind: 'ayah', surah: 2, ayah: 255, to: 257 });
  });

  it('resolves every hadith a ruqyah item cites', () => {
    for (const key of SESSION_KEYS) {
      for (const item of SESSIONS[key].items) {
        const refs = parseSourceRefs(item.src).filter((s) => s.kind !== 'text');
        // Every source line names at least one thing the app can open.
        expect({ id: item.id, refs: refs.length > 0 }).toEqual({ id: item.id, refs: true });
        // Nothing that looks like a book and number was dropped.
        const named = item.src.match(/(Bukh|Muslim|D[aā]w[uū]d|Tirmidh|Nasa|M[aā]jah)\S* \d+/g) ?? [];
        expect(refs.filter((s) => s.kind === 'hadith')).toHaveLength(named.length);
      }
    }
  });
});
