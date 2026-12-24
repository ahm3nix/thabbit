import {
  ALL_KEYS,
  LANG_NAME,
  LANG_PREFS,
  isRtl,
  parseLangPref,
  resolveLang,
  translate,
  type Key,
  type Lang,
} from '../i18n';
import { pluralCategory, pluralFallbacks } from '../plural';

/**
 * The catalogue is typed, so "is every key translated" is a compile-time
 * question and not one worth a test. What these cover is everything the type
 * cannot see: that no translated string was left as its English original, that
 * the placeholders agree across all three languages, and that the plural
 * machinery picks the right of six Arabic forms.
 */

const LANGS: Lang[] = ['en', 'ar', 'ur'];

/** The translations, i.e. every language that has to be checked against English. */
const TRANSLATED: Lang[] = ['ar', 'ur'];

describe('translate', () => {
  it('fills placeholders', () => {
    expect(translate('en', 'common.page', { page: 42 })).toBe('Page 42');
    expect(translate('ar', 'common.page', { page: 42 })).toBe('صفحة 42');
  });

  /**
   * A placeholder with nothing to fill it stays visible. An empty gap is a
   * mystery; `{name}` on screen is a bug report.
   */
  it('leaves an unmatched placeholder standing rather than blanking it', () => {
    expect(translate('en', 'today.readA11y')).toContain('{name}');
  });

  it('ignores extra variables', () => {
    expect(translate('en', 'tracking.finished', { count: 3 })).toBe('Finished');
  });
});

describe('plural forms', () => {
  it('has two forms in English', () => {
    expect(translate('en', 'common.pages', { count: 1 })).toBe('1 page');
    expect(translate('en', 'common.pages', { count: 2 })).toBe('2 pages');
    expect(translate('en', 'common.pages', { count: 0 })).toBe('0 pages');
  });

  /**
   * The reason `src/lib/plural.ts` exists. A two-form catalogue would say
   * "2 صفحة", which is the kind of wrong that reads as machine translation.
   */
  it('picks the right one of six in Arabic', () => {
    expect(translate('ar', 'common.pages', { count: 1 })).toBe('صفحة واحدة');
    expect(translate('ar', 'common.pages', { count: 2 })).toBe('صفحتان');
    expect(translate('ar', 'common.pages', { count: 3 })).toBe('3 صفحات');
    expect(translate('ar', 'common.pages', { count: 11 })).toBe('11 صفحة');
    expect(translate('ar', 'common.pages', { count: 100 })).toBe('100 صفحة');
  });

  /**
   * The plan card prints a measured average, which is the first count in this
   * app that is not a whole number of anything. It used to be rounded before
   * being categorised, so six tenths of a page asked for the singular.
   */
  it('never calls a fraction singular', () => {
    expect(translate('en', 'common.pages', { count: 0.6 })).toBe('0.6 pages');
    expect(translate('en', 'common.pages', { count: 1.5 })).toBe('1.5 pages');
    expect(translate('en', 'common.pages', { count: 1 })).toBe('1 page');
    expect(pluralCategory('en', 0.6)).toBe('other');
    expect(pluralCategory('ar', 1.5)).toBe('other');
    expect(pluralCategory('ur', 0.6)).toBe('other');
  });

  it('categorises by CLDR', () => {
    expect(pluralCategory('ar', 0)).toBe('zero');
    expect(pluralCategory('ar', 1)).toBe('one');
    expect(pluralCategory('ar', 2)).toBe('two');
    expect(pluralCategory('ar', 7)).toBe('few');
    expect(pluralCategory('ar', 103)).toBe('few');
    expect(pluralCategory('ar', 25)).toBe('many');
    expect(pluralCategory('ar', 100)).toBe('other');
    expect(pluralCategory('en', 1)).toBe('one');
    expect(pluralCategory('en', 0)).toBe('other');
  });

  it('always falls through to a form that exists', () => {
    for (const category of ['zero', 'one', 'two', 'few', 'many', 'other'] as const) {
      expect(pluralFallbacks(category).at(-1)).toBe('other');
    }
  });

  /**
   * An entry that spells out only `other` still has to answer for every count,
   * which is what makes writing all six optional rather than a trap.
   */
  it('answers any count from a one-form entry', () => {
    for (const n of [0, 1, 2, 3, 11, 100]) {
      expect(translate('ar', 'today.readTodayA11y', { count: n })).toContain(String(n));
    }
  });
});

describe('language resolution', () => {
  it('follows the phone only for "system"', () => {
    expect(resolveLang('system', 'ar-SA')).toBe('ar');
    expect(resolveLang('system', 'en-GB')).toBe('en');
    expect(resolveLang('ar', 'en-GB')).toBe('ar');
    expect(resolveLang('en', 'ar-SA')).toBe('en');
  });

  /** A half-translated interface is worse than a foreign one. */
  it('falls to English for a language this app does not speak', () => {
    expect(resolveLang('system', 'fr-FR')).toBe('en');
    expect(resolveLang('system', 'tr')).toBe('en');
    expect(resolveLang('system', undefined)).toBe('en');
  });

  it('accepts the tag in any case, with or without a region', () => {
    expect(resolveLang('system', 'AR')).toBe('ar');
    expect(resolveLang('system', 'ar_EG')).toBe('ar');
    expect(resolveLang('system', 'UR')).toBe('ur');
    expect(resolveLang('system', 'ur-PK')).toBe('ur');
  });

  /**
   * Android reports `ur_PK` with an underscore where iOS reports `ur-PK`.
   * Splitting on the hyphen alone read the whole string as the language and
   * dropped every Pakistani phone back to English.
   */
  it('splits the tag on either separator', () => {
    expect(resolveLang('system', 'ur_PK')).toBe('ur');
    expect(resolveLang('system', 'ur_IN')).toBe('ur');
  });

  /** Matched on the primary subtag, so a longer tag cannot match by prefix. */
  it('does not match a language that merely starts with the same letters', () => {
    expect(resolveLang('system', 'urh')).toBe('en');
    expect(resolveLang('system', 'ars')).toBe('en');
  });

  it('treats anything unrecognised as following the phone', () => {
    expect(parseLangPref(undefined)).toBe('system');
    expect(parseLangPref('fr')).toBe('system');
    expect(parseLangPref('ar')).toBe('ar');
    for (const p of LANG_PREFS) expect(parseLangPref(p)).toBe(p);
  });

  it('knows which way each language reads', () => {
    expect(isRtl('ar')).toBe(true);
    expect(isRtl('ur')).toBe(true);
    expect(isRtl('en')).toBe(false);
  });

  /** A language menu that names languages in a language you cannot read. */
  it('names each language in itself', () => {
    expect(LANG_NAME.ar).toMatch(/[؀-ۿ]/);
    expect(LANG_NAME.ur).toMatch(/[؀-ۿ]/);
    expect(LANG_NAME.en).toBe('English');
  });

  /**
   * Urdu and Arabic share a script, so a menu naming both in it must still name
   * them differently — pasting one into the other is the easy mistake here.
   */
  it('does not give two languages the same name', () => {
    expect(LANG_NAME.ur).not.toBe(LANG_NAME.ar);
  });
});

describe('the catalogue itself', () => {
  // Sampled rather than enumerated: `translate` is the only handle on the
  // strings, so this walks the keys the app actually calls with the most
  // interpolation in them.
  const WITH_VARS: [Key, Record<string, string | number>][] = [
    ['reset.confirmBody', { reviews: 'a', pages: 'b', category: 'c', scope: 'd' }],
    ['tracking.hedgeEarly', { days: '3 days' }],
    ['tracking.startRoundHint', {}],
    ['plan.measuredNote', {}],
    ['plan.catchUp', { count: 14 }],
    ['today.rangeFinishedBody', { count: 109, round: 1 }],
    ['editor.remindsAt', { name: 'Sabaq', time: '8:30 PM' }],
    ['tracking.behindBy', { amount: '1 page 6 lines' }],
    ['editor.resolvedLine', { range: 'r', from: 1, to: 2, count: 3 }],
    ['log.sweepHint', { count: 4 }],
  ];

  it('leaves no placeholder unfilled in either language', () => {
    for (const lang of LANGS) {
      for (const [key, vars] of WITH_VARS) {
        expect(translate(lang, key, vars)).not.toMatch(/\{\w+\}/);
      }
    }
  });

  /**
   * The failure mode a typed catalogue cannot catch: a key added to every side
   * with the English text pasted into the translations. Checked on the long
   * explanatory strings, which are the ones most likely to be left behind.
   */
  it('does not leave translated strings sitting in English', () => {
    const prose: Key[] = [
      'today.notStarted',
      'tracking.noPaceYet',
      'picker.whereBody',
      'reset.foot',
      'favHadith.none',
      'settings.offline',
      'editor.coversNote',
      'backup.exportBody',
    ];
    for (const lang of TRANSLATED) {
      for (const key of prose) {
        const text = translate(lang, key);
        expect(text).not.toBe(translate('en', key));
        expect(text).toMatch(/[؀-ۿ]/);
      }
    }
  });

  /**
   * Urdu is written in the Arabic script and is *not* Arabic, and the quickest
   * way to fake a translation is to copy the Arabic across. The script check
   * above would not notice; this does.
   */
  it('does not leave Urdu strings sitting in Arabic', () => {
    const identical = ALL_KEYS.filter(
      (key) =>
        !SAME_IN_SCRIPT.has(key) &&
        translate('ur', key, { count: 3 }) === translate('ar', key, { count: 3 }),
    );
    expect(identical).toEqual([]);
  });

  /**
   * The same check over every key, with the handful that are *meant* to read
   * the same on both sides named here.
   *
   * Naming them is the point: an exception list that has to be edited is an
   * exception list somebody reads. `onboarding.salaam` is Arabic in the English
   * interface too, `language.enHint` describes English in English so that it is
   * legible to whoever is about to switch to it, and the rest are proper nouns
   * or bare numbers with nothing to translate.
   */
  const SAME_ON_PURPOSE = new Set<Key>([
    'onboarding.salaam',
    // Each language's hint is written in that language and shown in all three,
    // so that the sentence confirming your choice is a sample of what you chose.
    'language.arHint',
    'language.enHint',
    'language.urHint',
    // The About page. The app's name is an Arabic word and is shown as one in
    // every build; the hadith is a quotation, so a translation prints the
    // Arabic *and* a rendering rather than a rendering alone; and a web
    // address has nothing to translate.
    'about.hadithArabic',
    // The ayah the name Thabbit is taken from (al-Furqan 25:32): a quotation, like the hadith.
    'about.ayahArabic',
    'about.github',
    // An em dash standing in for a figure that does not exist yet — no pages
    // read today, no pace measured. It is a typographic mark, not a word.
    'plan.none',
  ]);

  /**
   * Keys that are allowed to read the same in Arabic and Urdu specifically —
   * the quotation itself, and the app's name, which is the same word in both.
   */
  const SAME_IN_SCRIPT = new Set<Key>([
    // A hadith grade: one term in both languages.
    'hadith.tagHasan',
    // A place name, spelt the same in both.
    'prayer.m.qatar',
    'about.hadithArabic',
    'about.ayahArabic',
    'about.github',
    'language.arHint',
    'language.enHint',
    'language.urHint',
    'reminder.time',
    // Urdu takes صفحات as its plural of صفحہ, the same word Arabic uses, so
    // these genuinely coincide rather than having been copied across. Left as
    // صفحات rather than the more colloquial صفحے because the app's register is
    // formal throughout — worth a second opinion from an Urdu reader.
    'common.pages',
    'reset.pageCount',
    'select.count',
    'editor.rangeByPages',
    // Two numbers and an arrow. There is nothing here to translate.
    'range.arrow',
    // Likewise the em dash that stands in for a missing figure on the plan.
    'plan.none',
    // Urdu punctuates a list with the same Arabic comma Arabic does — U+060C is
    // the comma of both scripts, so this is one character that genuinely
    // coincides rather than one that was copied across. It differs from English,
    // which is the distinction the separator exists to make.
    'range.listSeparator',
  ]);

  it('has a distinct string in every translation for every key that needs one', () => {
    const identical = ALL_KEYS.flatMap((key) =>
      TRANSLATED.filter(
        (lang) =>
          !SAME_ON_PURPOSE.has(key) &&
          translate(lang, key, { count: 3 }) === translate('en', key, { count: 3 }),
      ).map((lang) => `${lang}:${key}`),
    );
    expect(identical).toEqual([]);
  });

  it('covers every key in every language', () => {
    expect(ALL_KEYS.length).toBeGreaterThan(300);
    for (const lang of LANGS) {
      for (const key of ALL_KEYS) {
        expect(typeof translate(lang, key, { count: 1 })).toBe('string');
        expect(translate(lang, key, { count: 1 }).length).toBeGreaterThan(0);
      }
    }
  });
});
