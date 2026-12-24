import { gradeKind, graderName, gradeTag, gradeText, sahihBook, shownGrades } from '../hadithGrade';

const tag = (...grades: [string, string][]) => gradeTag({ book: 'abudawud', ch: 1, grades });

describe('hadith grade tag', () => {
  it('sums up agreement, and says so when scholars differ', () => {
    expect(tag(['Al-Albani', 'Sahih'], ['Zubair Ali Zai', 'Isnaad Sahih'])).toBe('sahih');
    expect(tag(['Al-Albani', 'Hasan Sahih'], ['Zubair Ali Zai', 'Isnaad Hasan'])).toBe('sahihHasan');
    expect(tag(['Al-Albani', 'Hasan'])).toBe('hasan');
    expect(tag(['Al-Albani', 'Sahih'], ['Zubair Ali Zai', 'Daif'])).toBe('differ');
  });

  it('calls a hadith fabricated only when no one says merely weak', () => {
    expect(tag(['Al-Albani', 'Mawdu'])).toBe('fabricated');
    expect(tag(['Al-Albani', 'Mawdu'], ['Zubair Ali Zai', 'Daif'])).toBe('weak');
  });

  it('hides the lines that repeat al-Albani, and only those', () => {
    const shown = (...g: [string, string][]) => shownGrades(g).map(([who]) => who);
    expect(shown(['Abu Ghuddah', 'Sahih'], ['Al-Albani', 'Sahih'], ['Zubair Ali Zai', 'Sahih'])).toEqual(['Al-Albani', 'Zubair Ali Zai']);
    expect(shown(['Al-Albani', 'Sahih'], ['Ahmad Muhammad Shakir', 'Hasan'])).toEqual(['Al-Albani', 'Ahmad Muhammad Shakir']);
    expect(shown(['Al-Albani', 'Daif'], ['Abu Ghuddah', 'Sahih'])).toEqual(['Al-Albani', 'Abu Ghuddah']);
    expect(shown(['Abu Ghuddah', 'Sahih'])).toEqual(['Abu Ghuddah']);
  });

  it('counts those names only against al-Albani or without him', () => {
    expect(tag(['Al-Albani', 'Daif'], ['Abu Ghuddah', 'Sahih'])).toBe('differ');
    expect(tag(['Al-Albani', 'Sahih'], ['Abu Ghuddah', 'Hasan'])).toBe('sahih');
    expect(tag(['Abu Ghuddah', 'Sahih'])).toBe('sahih');
  });

  it('says nothing where the source says nothing', () => {
    expect(tag()).toBeNull();
    expect(tag(['Al-Albani', '-'])).toBeNull();
    expect(gradeKind('Mauquf')).toBeNull();
    expect(gradeKind('Shadh, Sahih')).toBeNull();
  });

  it('takes Bukhari and Muslim as sahih, but not Muslim’s introduction', () => {
    expect(gradeTag({ book: 'bukhari', ch: 1, grades: [] })).toBe('sahih');
    expect(gradeTag({ book: 'muslim', ch: 1, grades: [] })).toBe('sahih');
    expect(gradeTag({ book: 'muslim', ch: 0, grades: [] })).toBeNull();
    expect(sahihBook({ book: 'tirmidhi', ch: 1 })).toBeNull();
  });
});

describe('grade words', () => {
  it('are translated as terms, and left whole when one is unknown', () => {
    expect(gradeText('Isnaad Sahih', 'ur')).toBe('سند صحیح');
    expect(gradeText('Sahih Bukhari (12) Sahih Muslim (34)', 'ar')).toBe('صحيح البخاري (12) صحيح مسلم (34)');
    expect(gradeText('Sahih Something', 'ur')).toBe('Sahih Something');
    expect(gradeText('Daif', 'en')).toBe('Daif');
    expect(graderName('Al-Albani', 'ur')).toBe('البانی');
  });
});
