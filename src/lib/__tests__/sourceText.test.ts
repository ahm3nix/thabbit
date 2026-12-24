import { surahText } from '@/quran/gen';

/** The religious text is shown as the source has it: whole, and nothing stuck to it. */
describe('the Qur’an text', () => {
  const letters = (s: string) => s.replace(/ٱ/g, 'ا').replace(/[^\u0621-\u064a ]/g, '').replace(/ـ/g, '');
  const basmala = letters(surahText(1)!.ar[0]);

  // Tanzil writes the basmala before the first ayah of 112 surahs, twice (95 and 97) as
  // بِّسْمِ; those two stayed in the ayah until 2026-12-23.
  it('has the basmala as an ayah only in al-Fatihah', () => {
    for (let s = 2; s <= 114; s++) expect([s, letters(surahText(s)!.ar[0]).startsWith(basmala)]).toEqual([s, false]);
    expect(letters(surahText(95)!.ar[0]).split(' ')).toHaveLength(2);
  });

  it('has 6,236 ayahs and no broken character in any text', () => {
    let n = 0;
    for (let s = 1; s <= 114; s++) {
      const t = surahText(s)!;
      n += t.ar.length;
      for (const l of [t.ar, t.en, t.ur]) for (const a of l) expect(a.length > 0 && !a.includes('\ufffd')).toBe(true);
    }
    expect(n).toBe(6236);
  });
});
