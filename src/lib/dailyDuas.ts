import type { Lang } from '@/lib/i18n';

/**
 * The Library's daily du'as (2026-11-28). The text is not here: it is cut out of the
 * bundled hadith books by `scripts/build-daily-duas.py` from the rules in
 * `scripts/daily-duas/rules.py`, so every Arabic line is the book's own.
 *
 * The public build bundles `dailyDuas.gen.public.json` in its place (metro's `.public`
 * swap), which keeps the Arabic and drops sunnah.com's English and hadith-api's Urdu.
 */
type Tri = { en: string; ar: string; ur: string };

export type DailyDua = {
  id: string;
  t: Tri;
  /** How many times. */
  n: number;
  /** The reference, as the source line shows it: "Abū Dāwūd 3201 (ṣaḥīḥ)". */
  src: string;
  book: string;
  /** The row in hadith.db the text was cut from; for `book: 'quran'`, "surah:ayah". */
  num: string;
  ar: string;
  en?: string;
  ur?: string;
  /** The hadith's own words on why to say it. */
  virEn?: string;
  virUr?: string;
  /** Fields in our own words rather than the source's. */
  own?: string[];
};

/**
 * One step of a section's "how to" (2026-11-29), in our own words, naming the hadith it rests
 * on. Where the schools differ the step has `ways` instead — the janazah's first takbīr, his
 * choice to show both. A step with no `src` is the schools' practice.
 */
export type GuideStep = { t?: Tri; src?: string; ways?: { w: Tri; t: Tri; src?: string }[] };

export type DailySection = { id: string; t: Tri; guide?: GuideStep[]; items: DailyDua[] };

export const DAILY_SECTIONS: DailySection[] = (require('./dailyDuas.gen.json') as { sections: DailySection[] }).sections;

export function dailySection(id: string | undefined): DailySection | undefined {
  return DAILY_SECTIONS.find((s) => s.id === id);
}

/** The meaning in the reading language, or none: Arabic readers have the Arabic itself. */
export function meaningOf(d: DailyDua, lang: Lang): { text: string; own: boolean } | undefined {
  if (lang === 'ar') return undefined;
  const field = lang === 'ur' && d.ur ? 'ur' : d.en ? 'en' : undefined;
  if (!field) return undefined;
  return { text: d[field] as string, own: d.own?.includes(field) ?? false };
}

export function virtueOf(d: DailyDua, lang: Lang): string | undefined {
  if (lang === 'ar') return undefined;
  return (lang === 'ur' ? d.virUr : undefined) ?? d.virEn;
}
