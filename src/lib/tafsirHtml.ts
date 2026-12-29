/**
 * Tafsir entries (Quran.com's, and Quranpedia's and QuranEnc's in the public build), turned from their HTML into blocks a `Text` can
 * render.
 *
 * The entries arrive as a small amount of markup — paragraphs, a few headings,
 * divs, and spans marking the runs that are Qur'an. Only that structure is
 * kept. Every other tag is dropped and its words kept, so nothing the author
 * wrote is lost and nothing the site styled leaks in. The words themselves are
 * never touched; `plainWords` exists so a test can hold that to account.
 *
 * Kept free of imports: it runs on the phone the moment a surah downloads, and
 * in jest.
 */

export type Run = { text: string; quran?: boolean };
export type Block = { kind: 'p' | 'h'; runs: Run[] };

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      // fromCodePoint throws past 0x10FFFF; a lone surrogate is not a character.
      const ok = Number.isInteger(code) && code >= 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return ok ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const BLOCK = new Set(['p', 'div', 'li', 'ul', 'ol', 'blockquote', 'section', 'table', 'tr', 'hr']);
/** Quranpedia's text has its digits turned Arabic, inside tags too: <h٥>. */
const HEADING = /^h[1-6١-٦]$/;
/** Between the two halves of a line of verse, which the source keeps in two table cells. */
const HALF_GAP = '\u2003\u2003';

export function parseTafsir(html: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  /** Open inline spans, and whether each one is Qur'an. */
  const spans: boolean[] = [];
  let heading = false;

  const close = () => {
    if (current) {
      // Collapse the whitespace HTML would collapse, at the block's two ends.
      const runs = current.runs.filter((r) => r.text.length > 0);
      if (runs.length) {
        runs[0] = { ...runs[0], text: runs[0].text.replace(/^\s+/, '') };
        const last = runs.length - 1;
        runs[last] = { ...runs[last], text: runs[last].text.replace(/\s+$/, '') };
        const kept = runs.filter((r) => r.text.length > 0);
        if (kept.length) blocks.push({ kind: current.kind, runs: kept });
      }
    }
    current = null;
  };

  const push = (text: string) => {
    if (!text) return;
    const clean = decodeEntities(text).replace(/\s+/g, ' ');
    if (!current) {
      if (!clean.trim()) return;
      current = { kind: heading ? 'h' : 'p', runs: [] };
    }
    const quran = spans.some(Boolean);
    const prev = current.runs[current.runs.length - 1];
    if (prev && Boolean(prev.quran) === quran) prev.text += clean;
    else current.runs.push(quran ? { text: clean, quran: true } : { text: clean });
  };

  const tag = /<\s*(\/?)\s*([a-z0-9٠-٩]+)([^>]*)>/gi;
  let at = 0;
  let m: RegExpExecArray | null;
  while ((m = tag.exec(html))) {
    push(html.slice(at, m.index));
    at = tag.lastIndex;
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const attrs = m[3];
    if (name === 'br') {
      push('\n');
      continue;
    }
    if (HEADING.test(name)) {
      close();
      heading = !closing;
      continue;
    }
    if (BLOCK.has(name)) {
      close();
      continue;
    }
    if (name === 'td' || name === 'th') {
      // Added past `push`, which would collapse it to one space.
      const line = current as Block | null;
      if (!closing && line) line.runs[line.runs.length - 1].text += HALF_GAP;
      continue;
    }
    if (name === 'span') {
      if (closing) spans.pop();
      else if (!/\/\s*$/.test(attrs)) spans.push(/class\s*=\s*"[^"]*\b(arabic|qpc-hafs|book-ayah)\b/i.test(attrs));
    }
    // Any other tag is dropped; its words are pushed as they come.
  }
  push(html.slice(at));
  close();
  return blocks;
}

/**
 * Every letter, in order, with tags and whitespace gone — what must survive
 * parsing unchanged. Whitespace is left out of the comparison because HTML
 * decides it (an inline tag adds none; a block boundary does).
 */
export function plainLetters(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, '');
}

export function blocksLetters(blocks: Block[]): string {
  return blocks.map((b) => b.runs.map((r) => r.text).join('')).join('').replace(/\s+/g, '');
}
