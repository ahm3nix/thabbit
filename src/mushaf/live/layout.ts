import TEXT from './madina-text.json';

/**
 * Thabbit's mushaf, read as text: DigitalKhatt's 15-line Madina layout
 * (`quran_text_madina.ts` in digitalkhatt-js, MIT), parsed to JSON by a
 * tokenizer — never executed. 604 pages of lines; this file says what each line
 * is and which ayah every word belongs to. Ported from the live preview
 * (`design-preview/live-mushaf-preview.html`), which in turn reads the text the
 * way DigitalKhatt's own `qurantext.service.ts` does. Pure, so it is tested
 * without a phone.
 */

/**
 * A word on a text line. `a` is the ayah it belongs to, and `n` its place in
 * that ayah from 1 (0 for the ayah's end marker, which closes ayah `a`).
 */
export type LiveWord = { w: string; s: number; a: number; n: number; marker: boolean };

export type LiveLine =
  | { type: 'sura'; line: string; ratio: number; s: number }
  /** `opening`: pages 1–2, whose bismillah takes the font's `bism` forms rather than `basm`. */
  | { type: 'bism'; line: string; ratio: number; opening: boolean }
  | { type: 'text'; line: string; ratio: number; words: LiveWord[]; bism: boolean };

export type LivePageMeta = { first: LiveWord; last: LiveWord; juz: number };

export const PAGE_COUNT = 604;
/** DigitalKhatt's page: 255 wide by 410 high. */
export const PAGE_SHAPE = 255 / 410;

/**
 * Lines DigitalKhatt sets short of the full measure (line key = page × 15 +
 * line), copied from its service. Pages 1–2 are the opening pair, set as a
 * narrowing column.
 */
const WIDTHS = new Map<number, number>([
  [255 * 15 + 2, 0.74], [528 * 15 + 9, 0.6], [534 * 15 + 6, 0.7], [545 * 15 + 6, 0.75],
  [586 * 15 + 1, 0.81], [593 * 15 + 2, 0.81], [594 * 15 + 5, 0.63], [600 * 15 + 10, 0.75],
  [602 * 15 + 5, 0.63], [602 * 15 + 11, 0.9], [602 * 15 + 15, 0.53], [603 * 15 + 10, 0.66],
  [603 * 15 + 15, 0.6], [604 * 15 + 4, 0.55], [604 * 15 + 9, 0.55], [604 * 15 + 14, 0.675],
  [604 * 15 + 15, 0.5],
]);
for (let p = 1; p <= 2; p++) {
  for (const [l, v] of [[2, p === 1 ? 0.5 : 0.45], [3, 0.7], [4, 0.9], [5, 1], [6, 0.9], [7, 0.7], [8, 0.4]]) {
    WIDTHS.set(p * 15 + l, 0.95 * v);
  }
}

// Written as escapes, in the text's own mark order: an editor that normalises
// Arabic (shadda before fatha) would otherwise quietly stop these matching.
const BISM = [
  '\u0628\u0650\u0633\u0652\u0645\u0650 \u0671\u0644\u0644\u0651\u064E\u0647\u0650 \u0671\u0644\u0631\u0651\u064E\u062D\u0652\u0645\u064E\u0670\u0646\u0650 \u0671\u0644\u0631\u0651\u064E\u062D\u0650\u064A\u0645\u0650',
];
const SURA = 'سُورَةُ ';
export const RUB = '۞';
const DIGITS = '٠١٢٣٤٥٦٧٨٩';
const fromArabic = (s: string) => Number([...s].map((c) => DIGITS.indexOf(c)).join(''));

/** Where each juz begins (Hafs), each checked against the app's JUZ_START pages. */
const JUZ_AYAH: [number, number][] = [
  [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148], [5, 82], [6, 111], [7, 88], [8, 41],
  [9, 93], [11, 6], [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1], [25, 21], [27, 56],
  [29, 46], [33, 31], [36, 28], [39, 32], [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
];
export const JUZ_ARABIC = [
  'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
  'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر',
  'الثامن عشر', 'التاسع عشر', 'العشرون', 'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون',
  'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون',
  'التاسع والعشرون', 'الثلاثون',
];
export const juzOfAyah = (s: number, a: number) =>
  JUZ_AYAH.filter(([js, ja]) => js < s || (js === s && ja <= a)).length;

/** Surah number → its title line as the text writes it ("سُورَةُ …"). */
export const SURA_NAME: string[] = [];
/** Surah number → its last ayah. */
export const AYAH_COUNT: number[] = [];

/**
 * Every word gets its surah:ayah by walking the mushaf in order: a title line
 * opens the next surah, and a ۝N word closes ayah N.
 */
export const LIVE_PAGES: LiveLine[][] = (() => {
  let surah = 0;
  let ayah = 0;
  let n = 0;
  return (TEXT as string[][]).map((lines, pi) =>
    lines.map((line, li): LiveLine => {
      const ratio = WIDTHS.get((pi + 1) * 15 + li + 1) ?? 1;
      if (line.startsWith(SURA)) {
        surah++;
        ayah = 0;
        n = 0;
        SURA_NAME[surah] = line;
        return { type: 'sura', line, ratio, s: surah };
      }
      if (BISM.includes(line)) return { type: 'bism', line, ratio, opening: pi < 2 };
      const words = line.split(' ').map((w): LiveWord => {
        const m = w.match(/^۝([٠-٩]+)$/);
        if (m) {
          ayah = fromArabic(m[1]);
          AYAH_COUNT[surah] = ayah;
          n = 0;
          return { w, s: surah, a: ayah, n: 0, marker: true };
        }
        return { w, s: surah, a: ayah + 1, n: ++n, marker: false };
      });
      return { type: 'text', line, ratio, words, bism: pi < 2 && li === 1 };
    }),
  );
})();

export const LIVE_META: LivePageMeta[] = LIVE_PAGES.map((lines) => {
  const words = lines.flatMap((l) => (l.type === 'text' ? l.words.filter((w) => !w.marker) : []));
  const first = words[0];
  const last = words[words.length - 1];
  return { first, last, juz: juzOfAyah(first.s, first.a) };
});

/**
 * The page's furniture in em of its type size (the preview's "No frame", his
 * pick): a head with the surah and juz, 15 lines, and a foot with the page
 * number between rules. The type size is whatever lets all of it fill the
 * page height.
 */
export const GEOM = { pad: 0.25, side: 0.5, head: 1.35, foot: 1.45 } as const;
/**
 * Line pitch in em: DigitalKhatt's 1.77, with the type set a touch under it, less
 * what the larger head and foot took (2026-12-27), so the type kept its size.
 */
export const PITCH = 1.77 / 0.9 - 0.03;
export const typeSizeFor = (pageHeight: number) =>
  pageHeight / (2 * GEOM.pad + GEOM.head + GEOM.foot + 15 * PITCH);

/**
 * Where page `pi`'s lines sit, as fractions of the page's height: the top of
 * the first, the pitch, and how many there are. The opening pair has fewer
 * than 15 and sits in the middle. The type size scales with the page, so these
 * hold at any size — the cover, the taps and the drawing all read them.
 */
export function linesOf(pi: number): { top: number; pitch: number; count: number } {
  const k = 1 / (2 * GEOM.pad + GEOM.head + GEOM.foot + 15 * PITCH);
  const count = LIVE_PAGES[pi].length;
  const shift = count < 15 ? ((15 - count) * PITCH) / 2 : 0;
  return { top: (GEOM.pad + GEOM.head + shift) * k, pitch: PITCH * k, count };
}
