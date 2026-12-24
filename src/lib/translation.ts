import { IS_PUBLIC_EDITION } from '@/mushaf/edition';

import type { Lang } from './i18n';
import { isPackKey, type PackKey } from './langPacks';

/**
 * What the Qur'an translation shows, and which tafsir opens — kept pure so the
 * rules can be tested.
 *
 * **A set, not a choice.** The panel shows any mix of the ayah itself and three
 * translations — the ayah to read along, at-Tafsir al-Muyassar in Arabic,
 * Saheeh International in English, Dr. Israr Ahmad in Urdu — each switched on
 * and off on its own. The last one left cannot be switched off: an empty panel
 * is a panel that looks broken.
 *
 * **The tafsir follows the translation.** It opens in the language of the
 * translation switched on last (or the app's language if none is), and within
 * that language it is the tafsir last chosen there. Asked for by name: "if I
 * select translation in a specific language, tafsir comes in that language".
 *
 *   quran_translation        ayah,en
 *   quran_translation_last   en
 *   tafsir_<lang>            169
 */

/** The bundled four. */
export type BaseKey = 'ayah' | 'ar' | 'en' | 'ur';
/**
 * Anything that can be switched on: the bundled four, or a downloaded
 * translation as `x:<edition>` (see `src/lib/langPacks.ts`).
 */
export type TrKey = BaseKey | PackKey;
export const TR_ORDER: BaseKey[] = ['ayah', 'ar', 'en', 'ur'];
/** The three that are translations, in the order they are offered. */
export type TrLang = 'ar' | 'en' | 'ur';
export const TR_LANGS: TrLang[] = ['ar', 'en', 'ur'];
/** A translation line to draw: a bundled one or a downloaded one. */
export type TrShow = TrLang | PackKey;

export const TRANSLATION_KEY = 'quran_translation';
export const TRANSLATION_LAST_KEY = 'quran_translation_last';
export const tafsirKey = (lang: TrLang) => `tafsir_${lang}`;
/** Whether a routine's Qur'an cards carry their translation. */
export const DUA_TRANSLATION_KEY = 'dua_translation';

/** Untouched: the ayah, and the translation in the app's own language. */
export function defaultTranslation(lang: Lang): TrKey[] {
  return ['ayah', lang];
}

export function parseTranslation(value: string | undefined, lang: Lang): TrKey[] {
  if (!value) return defaultTranslation(lang);
  const parts = value.split(',');
  const picked: TrKey[] = [...TR_ORDER.filter((k) => parts.includes(k)), ...parts.filter(isPackKey)];
  return picked.length ? picked : defaultTranslation(lang);
}

/** Bundled first in their fixed order, then downloaded ones in the order they were switched on. */
function ordered(picked: readonly TrKey[]): TrKey[] {
  return [...TR_ORDER.filter((k) => picked.includes(k)), ...picked.filter(isPackKey)];
}

export function serializeTranslation(picked: TrKey[]): string {
  return ordered(picked).join(',');
}

/** One switched on or off. Returns null for the one that would leave nothing. */
export function toggleTranslation(picked: TrKey[], key: TrKey): TrKey[] | null {
  const next = picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key];
  if (!next.length) return null;
  return ordered(next);
}

/**
 * The translations to show where the ayah is already printed — a routine's
 * card, the tafsir screen. With none picked, the app's language rather than
 * nothing.
 */
export function translationsOnly(picked: TrKey[], lang: Lang): TrShow[] {
  const on: TrShow[] = [...TR_LANGS.filter((k) => picked.includes(k)), ...picked.filter(isPackKey)];
  return on.length ? on : [lang];
}

/** Every translation switched on, bundled or downloaded — none of the ayah. */
export function shownTranslations(picked: readonly TrKey[]): TrShow[] {
  return [...TR_LANGS.filter((k) => picked.includes(k)), ...picked.filter(isPackKey)];
}

/** Which language the tafsir follows: the translation switched on last, if it is still on. */
export function tafsirLang(picked: TrKey[], last: string | undefined, lang: Lang): TrLang {
  const on = TR_LANGS.filter((k) => picked.includes(k));
  if (!on.length) return lang;
  const l = last as TrLang;
  return on.includes(l) ? l : on[0];
}

export type TafsirInfo = {
  id: number;
  lang: TrLang;
  /** How it is named on its chip, in each language of the interface. */
  label: Record<Lang, string>;
  by: Record<Lang, string>;
  /** Named under the text. Quran.com in the personal build. */
  source?: 'quranpedia' | 'quranenc';
};

/**
 * The four tafsirs, by their Quran.com resource ids, in the order their chips
 * appear. Downloaded a surah at a time the first time they are opened.
 */
const PERSONAL_TAFSIRS: TafsirInfo[] = [
  {
    id: 169,
    lang: 'en',
    label: { en: 'Ibn Kathir · English', ar: 'ابن كثير · الإنجليزية', ur: 'ابن کثیر · انگریزی' },
    by: { en: 'Hafiz Ibn Kathir, abridged', ar: 'الحافظ ابن كثير، مختصر', ur: 'حافظ ابن کثیر، مختصر' },
  },
  {
    id: 160,
    lang: 'ur',
    label: { en: 'Ibn Kathir · Urdu', ar: 'ابن كثير · الأردية', ur: 'ابن کثیر · اردو' },
    by: { en: 'Hafiz Ibn Kathir', ar: 'الحافظ ابن كثير', ur: 'حافظ ابن کثیر' },
  },
  {
    id: 159,
    lang: 'ur',
    label: { en: 'Bayan ul Quran · Urdu', ar: 'بيان القرآن · الأردية', ur: 'بیان القرآن · اردو' },
    by: { en: 'Dr. Israr Ahmad', ar: 'د. إسرار أحمد', ur: 'ڈاکٹر اسرار احمد' },
  },
  {
    id: 91,
    lang: 'ar',
    label: { en: "as-Sa'di · Arabic", ar: 'السعدي · العربية', ur: 'السعدی · عربی' },
    by: { en: "Abd ar-Rahman as-Sa'di", ar: 'عبد الرحمن السعدي', ur: 'عبدالرحمن السعدی' },
  },
];

/**
 * The public build's seven, bundled in its database (`scripts/fetch-tafsir-public.py`).
 * Ids are that table's own. Quran.com's terms need written consent, so nothing here
 * comes from it: Quranpedia's licence covers the classical two and QuranEnc's published
 * terms the rest.
 */
const PUBLIC_TAFSIRS: TafsirInfo[] = [
  {
    id: 3,
    lang: 'ar',
    source: 'quranenc',
    label: { en: "as-Sa'di · Arabic", ar: 'السعدي · العربية', ur: 'السعدی · عربی' },
    by: { en: "Abd ar-Rahman as-Sa'di", ar: 'عبد الرحمن السعدي', ur: 'عبدالرحمن السعدی' },
  },
  {
    id: 1,
    lang: 'ar',
    source: 'quranpedia',
    label: { en: 'Ibn Kathir · Arabic', ar: 'ابن كثير · العربية', ur: 'ابن کثیر · عربی' },
    by: { en: 'Hafiz Ibn Kathir', ar: 'الحافظ ابن كثير', ur: 'حافظ ابن کثیر' },
  },
  {
    id: 2,
    lang: 'ar',
    source: 'quranpedia',
    label: { en: 'Jalalayn · Arabic', ar: 'الجلالين · العربية', ur: 'جلالین · عربی' },
    by: { en: 'al-Mahalli and as-Suyuti', ar: 'المحلي والسيوطي', ur: 'محلی اور سیوطی' },
  },
  {
    id: 5,
    lang: 'ar',
    source: 'quranenc',
    label: { en: 'Al-Mukhtasar · Arabic', ar: 'المختصر · العربية', ur: 'المختصر · عربی' },
    by: { en: 'Tafsir Center', ar: 'مركز تفسير', ur: 'مرکز تفسیر' },
  },
  {
    id: 7,
    lang: 'ar',
    source: 'quranenc',
    label: { en: 'Al-Muyassar · Arabic', ar: 'الميسر · العربية', ur: 'المیسر · عربی' },
    by: { en: 'King Fahd Complex', ar: 'مجمع الملك فهد', ur: 'شاہ فہد کمپلیکس' },
  },
  {
    id: 6,
    lang: 'en',
    source: 'quranenc',
    label: { en: 'Al-Mukhtasar · English', ar: 'المختصر · الإنجليزية', ur: 'المختصر · انگریزی' },
    by: { en: 'Tafsir Center', ar: 'مركز تفسير', ur: 'مرکز تفسیر' },
  },
  {
    id: 4,
    lang: 'ur',
    source: 'quranenc',
    label: { en: "as-Sa'di · Urdu", ar: 'السعدي · الأردية', ur: 'السعدی · اردو' },
    by: { en: "Abd ar-Rahman as-Sa'di", ar: 'عبد الرحمن السعدي', ur: 'عبدالرحمن السعدی' },
  },
];

export const TAFSIRS: TafsirInfo[] = IS_PUBLIC_EDITION ? PUBLIC_TAFSIRS : PERSONAL_TAFSIRS;

/** Untouched, per language: Ibn Kathir, Dr. Israr Ahmad (whose translation the Urdu is), as-Sa'di. */
export const TAFSIR_DEFAULT: Record<TrLang, number> = IS_PUBLIC_EDITION
  ? { en: 6, ur: 4, ar: 3 }
  : { en: 169, ur: 159, ar: 91 };

export function tafsirInfo(id: number): TafsirInfo | undefined {
  return TAFSIRS.find((t) => t.id === id);
}

/** The tafsir to open in a language: the one last chosen there, if it is one of ours and in that language. */
export function tafsirFor(lang: TrLang, saved: string | undefined): number {
  const id = Number(saved);
  const info = tafsirInfo(id);
  return info && info.lang === lang ? id : TAFSIR_DEFAULT[lang];
}
