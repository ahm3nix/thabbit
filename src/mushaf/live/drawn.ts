/**
 * A tappable word: its ayah (`key`, "s:a"), the word itself (`word`,
 * "s:a:n", n = 0 for an ayah's end marker), and where it was drawn.
 */
export type WordBox = { key: string; word: string; x: number; y: number; w: number; h: number };

/**
 * The words of each page as last drawn, as fractions of the page box — what a
 * tap is looked up in (`ayahAt.public.ts`). Drawing is the only thing that
 * knows where a shaped word ended up.
 */
const DRAWN = new Map<number, WordBox[]>();
export function drawnWords(page: number): WordBox[] | undefined {
  return DRAWN.get(page);
}
export function rememberWords(page: number, boxes: WordBox[], W: number, H: number) {
  DRAWN.set(
    page,
    boxes.map((b) => ({ ...b, x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H })),
  );
}
