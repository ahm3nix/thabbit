import {
  TAFSIR_DEFAULT,
  TAFSIRS,
  defaultTranslation,
  parseTranslation,
  serializeTranslation,
  tafsirFor,
  tafsirLang,
  toggleTranslation,
  translationsOnly,
} from '../translation';
import { blocksLetters, decodeEntities, parseTafsir, plainLetters } from '../tafsirHtml';

const entries = ['<h2>A heading</h2><p>Allah said, </p><div>أُوْلَـئِكَ</div><p>(They are) the believers.</p>'];

describe('translation choice', () => {
  it('defaults to the ayah and the app language', () => {
    expect(defaultTranslation('ur')).toEqual(['ayah', 'ur']);
    expect(parseTranslation(undefined, 'en')).toEqual(['ayah', 'en']);
  });

  it('round-trips in a fixed order whatever order it was picked in', () => {
    expect(serializeTranslation(['ur', 'ayah', 'ar'])).toBe('ayah,ar,ur');
    expect(parseTranslation('ur,ayah', 'en')).toEqual(['ayah', 'ur']);
  });

  it('falls back to the default on a row it cannot read', () => {
    expect(parseTranslation('xx,yy', 'ar')).toEqual(['ayah', 'ar']);
  });

  it('never lets the last one be switched off', () => {
    expect(toggleTranslation(['en'], 'en')).toBeNull();
    expect(toggleTranslation(['ayah', 'en'], 'ur')).toEqual(['ayah', 'en', 'ur']);
    expect(toggleTranslation(['ayah', 'en'], 'ayah')).toEqual(['en']);
  });

  it('shows a translation where the ayah is already printed, even with only the ayah picked', () => {
    expect(translationsOnly(['ayah'], 'ur')).toEqual(['ur']);
    expect(translationsOnly(['ayah', 'ar', 'en'], 'ur')).toEqual(['ar', 'en']);
  });
});

describe('the tafsir follows the translation', () => {
  it('uses the translation switched on last', () => {
    expect(tafsirLang(['ayah', 'en', 'ur'], 'ur', 'en')).toBe('ur');
    expect(tafsirLang(['ayah', 'en', 'ur'], 'en', 'en')).toBe('en');
  });

  it('ignores a last choice that has since been switched off', () => {
    expect(tafsirLang(['ayah', 'en'], 'ur', 'ar')).toBe('en');
  });

  it('uses the app language when only the ayah is on', () => {
    expect(tafsirLang(['ayah'], 'en', 'ur')).toBe('ur');
  });

  it('opens the default for a language until another of that language is chosen', () => {
    expect(tafsirFor('ur', undefined)).toBe(TAFSIR_DEFAULT.ur);
    // Whichever language this build offers more than one in.
    const other = TAFSIRS.find((t) => t.id !== TAFSIR_DEFAULT[t.lang])!;
    expect(tafsirFor(other.lang, String(other.id))).toBe(other.id);
  });

  it('refuses a saved tafsir of another language or an unknown one', () => {
    expect(tafsirFor('ur', String(TAFSIR_DEFAULT.en))).toBe(TAFSIR_DEFAULT.ur);
    expect(tafsirFor('en', '12345')).toBe(TAFSIR_DEFAULT.en);
  });

  it('has a default in every language that is one of the offered tafsirs', () => {
    for (const [lang, id] of Object.entries(TAFSIR_DEFAULT)) {
      expect(TAFSIRS.find((t) => t.id === id)?.lang).toBe(lang);
    }
  });
});

describe('tafsir HTML', () => {
  it('keeps paragraphs, headings and the runs that are Qur\'an', () => {
    const blocks = parseTafsir(
      '<h2>Which was revealed in Makkah</h2><p>He said <span class="arabic qpc-hafs brown">{ اللَّهُ الصَّمَدُ }</span> means this.</p>',
    );
    expect(blocks).toEqual([
      { kind: 'h', runs: [{ text: 'Which was revealed in Makkah' }] },
      {
        kind: 'p',
        runs: [{ text: 'He said ' }, { text: '{ اللَّهُ الصَّمَدُ }', quran: true }, { text: ' means this.' }],
      },
    ]);
  });

  it('keeps text that sits outside any tag, and unknown tags\' words', () => {
    const html = 'سورۃ اخلاص کی فضیلت:<div lang="ur" class="ur"><p class="ur">مسند احمد میں <span class="saw"> صلی اللہ علیہ وسلم </span> ہے<sup>1</sup></p></div>';
    const blocks = parseTafsir(html);
    expect(blocks[0].runs[0].text).toBe('سورۃ اخلاص کی فضیلت:');
    expect(blocksLetters(blocks)).toBe(plainLetters(html));
  });

  it('decodes entities and never changes a word', () => {
    const html = '<p>Ibn &#39;Abbas &amp; Mujahid said &quot;one&quot;&nbsp;thing.</p>';
    expect(parseTafsir(html)[0].runs[0].text).toBe("Ibn 'Abbas & Mujahid said \"one\" thing.");
    expect(blocksLetters(parseTafsir(html))).toBe(plainLetters(html));
  });

  it('keeps every letter of real entries from the four tafsirs', () => {
    // Twelve per tafsir across the shorter 60%, fetched from Quran.com: Ibn Kathir in English and
    // Urdu, Bayan ul Quran, as-Sa'di.
    for (const html of entries as string[]) {
      expect(blocksLetters(parseTafsir(html))).toBe(plainLetters(html));
    }
  });

  it('puts each line of a poem on its own, with a gap between its halves', () => {
    const html = "قال:<table class='poem'><tr><td>صدر أول</td><td>عجز أول</td></tr><tr><td>صدر ثان</td><td>عجز ثان</td></tr></table>يعني كذا<hr>حاشية";
    const blocks = parseTafsir(html);
    expect(blocks.map((b) => b.runs.map((r) => r.text).join(''))).toEqual([
      'قال:',
      'صدر أول\u2003\u2003عجز أول',
      'صدر ثان\u2003\u2003عجز ثان',
      'يعني كذا',
      'حاشية',
    ]);
    expect(blocksLetters(blocks)).toBe(plainLetters(html));
  });

  it('reads a heading whose number is written in Arabic digits', () => {
    const html = '<h٥>جزء من السابقة:</h٥><span>فإذا تقرر</span><h٣>باب</h٣>ثم';
    expect(parseTafsir(html)).toEqual([
      { kind: 'h', runs: [{ text: 'جزء من السابقة:' }] },
      { kind: 'p', runs: [{ text: 'فإذا تقرر' }] },
      { kind: 'h', runs: [{ text: 'باب' }] },
      { kind: 'p', runs: [{ text: 'ثم' }] },
    ]);
  });

  it('returns nothing for an empty entry', () => {
    expect(parseTafsir('')).toEqual([]);
    expect(parseTafsir('<p> </p>')).toEqual([]);
  });
});

describe('decodeEntities with a bad character code', () => {
  it('leaves a code past Unicode, or a lone surrogate, as written', () => {
    expect(decodeEntities('a&#99999999;b')).toBe('a&#99999999;b');
    expect(decodeEntities('a&#xD800;b')).toBe('a&#xD800;b');
    expect(decodeEntities('&#x41;')).toBe('A');
  });
});
