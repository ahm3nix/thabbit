import { hadeethCorrections, tafsirCorrections } from '@/lib/corrections';

describe('corrections shown under texts that may not be changed', () => {
  it('finds the ones inside the ayahs of an entry, and no others', () => {
    expect(tafsirCorrections(4, 2, 225, 225)).toEqual([{ old: 'درگز', right: 'درگزر' }]);
    expect(tafsirCorrections(4, 2, 226, 230)).toEqual([]);
    expect(tafsirCorrections(1, 2, 1, 286)).toEqual([]);
  });

  it('gives a hadith the ones of its language and of its Arabic', () => {
    expect(hadeethCorrections(2750, 'en')).toEqual([{ old: 'preformed', right: 'performed' }]);
    expect(hadeethCorrections(2750, 'ur')).toEqual([]);
    expect(hadeethCorrections(3150, 'en')).toHaveLength(1);
  });
});
