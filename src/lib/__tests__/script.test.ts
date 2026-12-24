import { isArabicText } from '../script';

/**
 * A category has one name, and this is the only thing that decides how it is
 * set. Getting it wrong is not cosmetic: an Arabic name in the Latin UI face,
 * uppercased and letter-spaced, is unreadable rather than merely plain.
 */
describe('isArabicText', () => {
  it('recognises the names people actually give their revision', () => {
    for (const name of ['سبق', 'سبقی', 'منزل', 'مراجعة', 'دور']) {
      expect(isArabicText(name)).toBe(true);
    }
  });

  it('leaves Latin names alone', () => {
    for (const name of ['Sabaq', "Muraja'ah", 'In salah', 'With ustadh', 'Juz 30']) {
      expect(isArabicText(name)).toBe(false);
    }
  });

  it('reads a mixed name as Arabic — one Arabic word is enough', () => {
    // "سبق 2" is an Arabic name with a digit on it. Setting it in the Latin face
    // because most of its characters are ASCII answers the wrong half.
    expect(isArabicText('سبق 2')).toBe(true);
    expect(isArabicText('Sabaq سبق')).toBe(true);
  });

  it('recognises Urdu and Persian letters, which are in the same blocks', () => {
    expect(isArabicText('پارہ')).toBe(true);
    expect(isArabicText('یاد')).toBe(true);
  });

  it('says no to an empty or blank name', () => {
    expect(isArabicText('')).toBe(false);
    expect(isArabicText('   ')).toBe(false);
  });

  it('is not fooled by digits or punctuation alone', () => {
    expect(isArabicText('30')).toBe(false);
    expect(isArabicText('1 → 21')).toBe(false);
  });

  // Arabic-Indic digits sit inside the Arabic block, and a name written in them
  // belongs in the Arabic face with the rest of that user's writing.
  it('reads Arabic-Indic digits as Arabic', () => {
    expect(isArabicText('٣٠')).toBe(true);
  });
});
