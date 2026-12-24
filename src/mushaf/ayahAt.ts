import { ayahsOnPages, type AyahRef } from '@/quran/text';

import { drawnWords } from './live/drawn';
import { LIVE_PAGES, linesOf, type LiveLine } from './live/layout';

/**
 * Which ayah is under a point, for the public build's drawn mushaf — the same
 * questions `ayahAt.ts` answers from measurements of the scans, answered here
 * from the layout itself: the lines are exact, and so are the words, once the
 * page has been drawn (`drawnWords`). Before that, a word is found by its
 * share of the line, which is near enough to open the right popup.
 */

const ref = (s: number, a: number): AyahRef => ({ surah: s, ayah: a });

/** The printed line (0-based) at a height, as a fraction of the page's. */
function rowAt(page: number, y: number): number {
  const { top, pitch, count } = linesOf(page - 1);
  return Math.max(0, Math.min(count - 1, Math.floor((y - top) / pitch)));
}

/** The line (1–15) a height falls on — of the fifteen everything else counts. */
export function lineAt(page: number, y: number): number {
  const { top, pitch, count } = linesOf(page - 1);
  const n = Math.ceil(((y - top) / (pitch * count)) * 15);
  return Math.max(1, Math.min(15, n));
}

const words = (l: LiveLine) => (l.type === 'text' ? l.words : []);

export function ayahAt(page: number, x: number, y: number): AyahRef | undefined {
  const lines = LIVE_PAGES[page - 1];
  if (!lines) return undefined;
  const drawn = drawnWords(page);
  if (drawn) {
    const hit = drawn.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (hit) {
      const [s, a] = hit.key.split(':').map(Number);
      return ref(s, a);
    }
  }
  const row = rowAt(page, y);
  const line = lines[row];
  const ws = words(line);
  if (ws.length) {
    // Right to left: the first word is at the line's right-hand end.
    const i = Math.max(0, Math.min(ws.length - 1, Math.floor((1 - x) * ws.length)));
    return ref(ws[i].s, ws[i].a);
  }
  // A surah's title band or its bismillah: what they introduce is the ayah below.
  for (let i = row + 1; i < lines.length; i++) {
    const w = words(lines[i])[0];
    if (w) return ref(w.s, w.a);
  }
  for (let i = row - 1; i >= 0; i--) {
    const ws2 = words(lines[i]);
    if (ws2.length) return ref(ws2[ws2.length - 1].s, ws2[ws2.length - 1].a);
  }
  return ayahsOnPages([page])[0];
}

/**
 * The last ayah that starts on or before the last line uncovered, once `lines`
 * of the fifteen are uncovered. A title band or bismillah as the last line
 * reached counts as the ayah before it; nothing uncovered is the page's first.
 */
export function ayahThroughLine(page: number, lines: number): AyahRef | undefined {
  const first = ayahsOnPages([page])[0];
  const printed = LIVE_PAGES[page - 1];
  if (!printed || lines < 1) return first;
  const reached = Math.min(printed.length, Math.ceil((lines * printed.length) / 15));
  for (let i = reached - 1; i >= 0; i--) {
    const ws = words(printed[i]).filter((w) => !w.marker);
    if (ws.length) return ref(ws[ws.length - 1].s, ws[ws.length - 1].a);
  }
  return first;
}

/**
 * The word under a point, as `surah:ayah:word` — for marking a slip on the
 * word itself while reciting. Only from the drawn page: a guess would put a
 * mistake on the wrong word, which is worse than leaving it on the line.
 * An ayah's end marker is not a word anyone recites, so it is never one.
 */
export function wordAt(page: number, x: number, y: number): string | undefined {
  const hit = drawnWords(page)?.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  return hit && !hit.word.endsWith(':0') ? hit.word : undefined;
}
