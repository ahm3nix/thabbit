import { parseQuranEncTitle, quranEncCatalogue, quranEncText } from '../quranEnc';

describe('QuranEnc', () => {
  it('reads the language and translator from a title, whatever its case', () => {
    expect(parseQuranEncTitle('French Translation - Rachid Maach')).toEqual({ language: 'French', author: 'Rachid Maach' });
    expect(parseQuranEncTitle('French translation - Noor International Center').language).toBe('French');
    expect(parseQuranEncTitle('Spanish Translation (Latin American) - issued by Noor International').language).toBe('Spanish');
  });

  it('groups by language, keeps English and Urdu, and carries the version', () => {
    const c = quranEncCatalogue([
      { key: 'urdu_junagarhi', direction: 'rtl', language_iso_code: 'ur', version: '1.1.3', title: 'Urdu Translation - Muhammad Junagarhi' },
      { key: 'english_rwwad', direction: 'ltr', language_iso_code: 'en', version: '1.0.20', title: 'English Translation - Rowwad Translation Center' },
    ]);
    expect(c.map((l) => l.language)).toEqual(['English', 'Urdu']);
    expect(c[1].packs[0]).toMatchObject({ id: 'urdu_junagarhi', version: '1.1.3', rtl: true });
  });

  it('keeps footnotes with the ayah', () => {
    expect(quranEncText({ sura: '1', aya: '1', translation: 'Text', footnotes: 'Note' })).toBe('Text\nNote');
    expect(quranEncText({ sura: '1', aya: '1', translation: 'Text', footnotes: '' })).toBe('Text');
  });
});

describe('QuranEnc keys that would become a folder path', () => {
  it('are left out of the catalogue', () => {
    const entry = (key: string) => ({ key, direction: 'ltr', language_iso_code: 'fr', version: '1', title: `French Translation - ${key}` });
    const keys = ['../../SQLite', 'a/b', '..', '', 'x'.repeat(100), 'french_montada', 'ben-muhiuddinkhan'];
    const ids = quranEncCatalogue(keys.map(entry)).flatMap((l) => l.packs.map((p) => p.id));
    expect(ids.sort()).toEqual(['ben-muhiuddinkhan', 'french_montada']);
  });
});
