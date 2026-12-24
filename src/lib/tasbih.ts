import type { DayStr } from './dates';
import type { Tri } from './duaContent';
import type { PrayerName } from './prayer';

/**
 * The tasbih after each prayer, counted one tap at a time. Recommended in the
 * 2026-10-16 plan and approved with it.
 *
 * Two narrations, both in Sahih Muslim, offered as a choice the way the
 * ruqyah's counts are, rather than one picked for him:
 *
 *  - **Muslim 597** (Abu Hurayrah; 1352 in the app's numbering): 33 tasbih,
 *    33 tahmid, 33 takbir — "that is ninety-nine" — and the tahlil "to
 *    complete the hundred".
 *  - **Muslim 596** (Ka'b ibn 'Ujrah; 1349 here): 33, 33 and 34 takbir.
 *
 * Both numbers were checked against the hadith-api record each row was built
 * from (its `arabicnumber` is 597.01 and 596.01). The tahlil is copied from the
 * bundled text of 597 letter for letter; the three short phrases are the words
 * the narrations name. Their English is the bundled translation of 596 and of
 * 597; the Urdu of the tahlil is the bundled Urdu of Muslim 2691 (6842 here),
 * which gives the same words in full.
 *
 * The count is kept per prayer, not per day: it belongs to the prayer just
 * prayed, so after the next one it starts empty. One short row:
 *
 *   tasbih            2026-10-16:dhuhr|57
 *   tasbih_narration  m597 | m596          (absent means m597)
 */
export const TASBIH_KEY = 'tasbih';
export const TASBIH_NARRATION_KEY = 'tasbih_narration';

export type NarrationId = 'm597' | 'm596';
export const NARRATION_IDS: NarrationId[] = ['m597', 'm596'];

export type PhraseId = 'subhan' | 'hamd' | 'takbir' | 'tahlil';

export const PHRASES: Record<PhraseId, { ar: string; t: Tri }> = {
  subhan: {
    ar: 'سُبْحَانَ اللَّهِ',
    t: { en: 'Glory be to Allah', ur: 'اللہ پاک ہے' },
  },
  hamd: {
    ar: 'الْحَمْدُ لِلَّهِ',
    t: { en: 'Praise be to Allah', ur: 'سب تعریف اللہ کے لیے ہے' },
  },
  takbir: {
    ar: 'اللَّهُ أَكْبَرُ',
    t: { en: 'Allah is most Great', ur: 'اللہ سب سے بڑا ہے' },
  },
  tahlil: {
    ar: 'لاَ إِلَهَ إِلاَّ اللَّهُ وَحْدَهُ لاَ شَرِيكَ لَهُ لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَىْءٍ قَدِيرٌ',
    t: {
      en: 'None is worthy of worship but Allah, alone, with no partner. His is the kingdom and His is all praise, and He has power over everything',
      ur: 'اللہ کے سوا کوئی معبود نہیں، وہ تنہا ہے، اس کا کوئی ساجھی نہیں۔ بادشاہت اسی کی ہے، سب تعریف اسی کے لیے ہے، اور وہ ہر چیز پر پوری قدرت رکھتا ہے',
    },
  },
};

export type Narration = {
  steps: { id: PhraseId; n: number }[];
  /** As it is cited on sunnah.com. */
  ref: string;
  /** Where it opens in the app's own hadith screens. */
  hadith: { book: 'muslim'; num: string };
};

export const NARRATIONS: Record<NarrationId, Narration> = {
  m597: {
    steps: [
      { id: 'subhan', n: 33 },
      { id: 'hamd', n: 33 },
      { id: 'takbir', n: 33 },
      { id: 'tahlil', n: 1 },
    ],
    ref: 'Muslim 597',
    hadith: { book: 'muslim', num: '1352' },
  },
  m596: {
    steps: [
      { id: 'subhan', n: 33 },
      { id: 'hamd', n: 33 },
      { id: 'takbir', n: 34 },
    ],
    ref: 'Muslim 596',
    hadith: { book: 'muslim', num: '1349' },
  },
};

export function parseNarration(value: string | undefined): NarrationId {
  return value === 'm596' ? 'm596' : 'm597';
}

export function totalOf(narration: NarrationId): number {
  return NARRATIONS[narration].steps.reduce((sum, s) => sum + s.n, 0);
}

/** The prayer the count belongs to: the one in progress, or the day itself before a place is set. */
export function periodFor(today: DayStr, current: PrayerName | null): string {
  return `${today}:${current ?? 'day'}`;
}

/** Taps so far for this period; a row from another prayer, or garbled, is none. */
export function parseTasbih(value: string | undefined, period: string, narration: NarrationId): number {
  if (!value) return 0;
  const bar = value.lastIndexOf('|');
  if (bar < 0 || value.slice(0, bar) !== period) return 0;
  const n = Number(value.slice(bar + 1));
  return Number.isInteger(n) && n >= 0 ? Math.min(n, totalOf(narration)) : 0;
}

export function serializeTasbih(period: string, count: number): string {
  return `${period}|${count}`;
}

export type TasbihStep = {
  /** Which phrase is being said, or the last one once all are done. */
  index: number;
  id: PhraseId;
  /** Said of this phrase so far. */
  within: number;
  n: number;
  done: boolean;
};

/** Where `count` taps stand in the narration's order. */
export function stepAt(narration: NarrationId, count: number): TasbihStep {
  const steps = NARRATIONS[narration].steps;
  let left = count;
  for (let i = 0; i < steps.length; i++) {
    if (left < steps[i].n) return { index: i, id: steps[i].id, within: left, n: steps[i].n, done: false };
    left -= steps[i].n;
  }
  const last = steps.length - 1;
  return { index: last, id: steps[last].id, within: steps[last].n, n: steps[last].n, done: true };
}

/**
 * Whether Today's prayer card offers it: from the prayer's time for the hour
 * after, which covers praying late in the window without leaving it up all
 * afternoon.
 */
export const TASBIH_OFFER_MS = 60 * 60_000;

export function tasbihOffer(
  times: Record<PrayerName, Date>,
  current: PrayerName | null,
  now: Date,
): PrayerName | null {
  if (!current || current === 'sunrise') return null;
  const since = now.getTime() - times[current].getTime();
  return since >= 0 && since < TASBIH_OFFER_MS ? current : null;
}
