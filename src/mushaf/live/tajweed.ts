import { LIVE_PAGES, type LiveWord } from './layout';
import type { Rule } from './rules';

/**
 * Which tajweed rule each character of the drawn mushaf falls under, worked out
 * from the text itself (his ask, 2026-12-26: "make Quran coloured just like in
 * personal"). The Madina text already writes most of it: a letter with neither
 * vowel nor sukun is merged or hidden, "open" tanween is merged or hidden, a small
 * meem is iqlab, and a maddah sign is a long madd. So the rules here read signs
 * more than they reason. The eight groups are the usual ones of a coloured mushaf.
 *
 * An ayah's end is read as a stop, as coloured mushafs do: the last letter's
 * qalqalah and the madd before it are shown, and nothing merges across it.
 *
 * Pure, so it is tested without a phone. Not checked by a qari.
 */
// Written as escapes: an editor that reorders Arabic marks cannot then break them.
const FATHA = '\u064E', DAMMA = '\u064F', KASRA = '\u0650', SHADDA = '\u0651', SUKUN = '\u0652';
const MADDAH = '\u0653', DAGGER = '\u0670', SMALL_WAW = '\u06E5', SMALL_YEH = '\u06E6', HIGH_YEH = '\u06E7';
const SILENT = '\u06DF', IMALA = '\u065C', TATWEEL = '\u0640', WASLA = '\u0671', JOINER = '\u034F';
const TANWEEN = '\u064B\u064C\u064D', OPEN_TANWEEN = '\u08F0\u08F1\u08F2', SMALL_MEEM = '\u06E2\u06ED';
const VOWELS = FATHA + DAMMA + KASRA + TANWEEN + OPEN_TANWEEN + IMALA;
/** Stop signs, the sajdah sign and the rub mark: never coloured. */
const SIGN = /[\u06D6-\u06DC\u06DE\u06E9]/;
const BASE = /[\u0621-\u064A\u0671]/;

const ALEF = 'ا', WAW = 'و', YEH = 'ي', MAKSURA = 'ى', NOON = 'ن', MEEM = 'م', LAM = 'ل', REH = 'ر', HEH = 'ه';
const HEAVY = 'خصضغطقظ';
const QALQALAH = 'قطبجد';

type Letter = { ch: string; at: number; marks: { ch: string; at: number }[] };

function lettersOf(w: string): Letter[] {
  const out: Letter[] = [];
  [...w].forEach((ch, at) => {
    if (BASE.test(ch)) out.push({ ch, at, marks: [] });
    else if (!SIGN.test(ch)) out[out.length - 1]?.marks.push({ ch, at });
  });
  return out;
}

const has = (l: Letter | undefined, set: string) => !!l && l.marks.some((m) => set.includes(m.ch));
const isHamza = (l: Letter) => l.ch === 'ء' || has(l, '\u0654\u0655');
/** A tatweel that only carries a small letter is not a letter of its own. */
const isCarrier = (l: Letter) => l.ch === TATWEEL && !isHamza(l);
const isBare = (l: Letter) => !has(l, VOWELS + SHADDA + SUKUN + SILENT) && !isHamza(l) && !isCarrier(l);
const isLong = (l: Letter) => (l.ch === ALEF || l.ch === WAW || l.ch === YEH || l.ch === MAKSURA) && isBare(l);

/** The last vowel a word leaves in the mouth, for the lam of Allah's name in the next. */
function endsInKasra(w: string | null): boolean {
  if (!w) return false;
  const ls = lettersOf(w);
  for (let i = ls.length - 1; i >= 0; i--) {
    if (has(ls[i], TANWEEN + OPEN_TANWEEN + KASRA)) return true; // tanween's noon takes a kasra
    if (has(ls[i], FATHA + DAMMA)) return false;
    if (ls[i].ch === YEH && isBare(ls[i])) return true;
  }
  return false;
}

/**
 * The rule for each character of `w`. `prev` and `next` are the words either side
 * in the same surah, null at its start and before an ayah's end marker.
 */
export function rulesOf(w: string, prev: string | null, next: string | null): (Rule | null)[] {
  const ls = lettersOf(w);
  const out: (Rule | null)[] = [...w].map(() => null);
  const real = ls.filter((l) => !isCarrier(l));
  const nextFirst = next ? lettersOf(next)[0] : undefined;
  const stop = next === null;

  const whole = (l: Letter, r: Rule) => {
    out[l.at] = r;
    for (const m of l.marks) if (m.ch !== DAGGER && m.ch !== SMALL_WAW && m.ch !== SMALL_YEH) out[m.at] = r;
  };
  const marks = (l: Letter, set: string, r: Rule) => {
    for (const m of l.marks) if (set.includes(m.ch)) out[m.at] = r;
  };
  /** The next letter said after `real[i]`, over written-but-silent ones, into the next word. */
  const after = (i: number): Letter | undefined => {
    for (let j = i + 1; j < real.length; j++) if (!has(real[j], SILENT)) return real[j];
    return nextFirst;
  };

  // The opening letters (alif lam meem and the like) carry no vowels, only maddahs.
  const opening = real.length > 0 && real.every((l) => !has(l, VOWELS + SHADDA + SUKUN)) && real.some((l) => has(l, MADDAH)) &&
    !real.some(isHamza);

  real.forEach((l, i) => {
    const nx = after(i);
    const pv = real[i - 1];
    const last = i === real.length - 1;

    // Weakest first: what follows overrides.
    if (HEAVY.includes(l.ch)) whole(l, 'heavy');
    if (l.ch === REH && (stop && last ? isHeavyRaAtStop(real, i) : isHeavyRa(real, i, prev))) whole(l, 'heavy');
    if (l.ch === LAM && has(l, SHADDA) && has(l, FATHA) && pv && (pv.ch === LAM || pv.ch === WASLA) &&
      real[i + 1]?.ch === HEH && (i + 2 === real.length || (real[i + 2].ch === MEEM && has(real[i + 2], SHADDA)))) {
      // Allah's name: heavy unless a kasra comes before it.
      let j = i - 1;
      while (j >= 0 && !has(real[j], VOWELS) && real[j].ch !== ALEF) j--;
      const light = j >= 0 ? has(real[j], KASRA) : endsInKasra(prev);
      if (!light) whole(l, 'heavy');
    }
    if (QALQALAH.includes(l.ch) && (has(l, SUKUN) || (stop && last && !opening))) whole(l, 'qalqalah');

    if (opening) {
      if (has(l, MADDAH)) whole(l, 'madd6');
      else if (l.ch === REH) whole(l, 'heavy');
      return;
    }

    if ((l.ch === NOON || l.ch === MEEM) && has(l, SHADDA)) whole(l, 'ghunnah');
    if (has(l, SILENT)) whole(l, 'silent');
    if (l.ch === WASLA && i > 0) whole(l, 'silent');
    if (l.ch === WAW && isBare(l) && has(l, DAGGER)) whole(l, 'silent');

    // What this word's first letter receives from the one before.
    if (i === 0 && prev && 'ينمو'.includes(l.ch)) {
      const p = lettersOf(prev).filter((x) => !isCarrier(x));
      const pl = p[p.length - 1];
      if ((pl?.ch === NOON && isBare(pl) && !has(pl, MADDAH)) || p.some((x) => has(x, OPEN_TANWEEN))) whole(l, 'ghunnah');
    }

    // Noon and meem without a sukun, tanween, iqlab.
    if (l.ch === NOON && isBare(l) && nx) whole(l, 'ينمولر'.includes(nx.ch) ? 'silent' : 'ghunnah');
    if (l.ch === MEEM && isBare(l) && nx?.ch === 'ب') whole(l, 'ghunnah');
    if (has(l, OPEN_TANWEEN) && nextFirst) {
      marks(l, OPEN_TANWEEN + JOINER, 'ينمولر'.includes(nextFirst.ch) ? 'silent' : 'ghunnah');
    }
    if (has(l, SMALL_MEEM) && !stop) {
      if (l.ch === NOON) whole(l, 'silent');
      marks(l, SMALL_MEEM, 'ghunnah');
    }

    // Any other letter left bare before a doubled one is merged into it.
    if (isBare(l) && !isLong(l) && !'نمطق'.includes(l.ch) && l.ch !== WASLA && nx && has(nx, SHADDA) && !(l.ch === LAM && nx.ch === LAM)) {
      whole(l, 'silent');
    }

    // Madd.
    const small = DAGGER + SMALL_WAW + SMALL_YEH;
    if (has(l, small) && !(last && stop && !has(l, DAGGER)) && !(last && l.ch === MAKSURA)) marks(l, small, 'madd2');
    if (has(l, MADDAH) && nx) {
      const r: Rule = nx && isHamza(nx) ? 'madd45' : 'madd6';
      if (isLong(l)) {
        whole(l, r);
        marks(l, DAGGER, r);
      } else marks(l, small + MADDAH, r);
    }
    if (stop && i === real.length - 2 && !has(l, MADDAH) && !isLong(real[i + 1]) && !has(real[i + 1], SILENT)) {
      const leen = (l.ch === WAW || l.ch === YEH) && has(l, SUKUN) && has(pv, FATHA);
      if (isLong(l) && !has(l, DAGGER) && l.ch !== MAKSURA) whole(l, 'madd246');
      else if (leen) whole(l, 'madd246');
      else if (has(l, DAGGER)) marks(l, DAGGER, 'madd246');
    }
  });

  // A small yeh on a tatweel belongs to no letter above.
  for (const l of ls) if (isCarrier(l)) marks(l, DAGGER + HIGH_YEH, 'madd2');
  // The joiner is invisible, but a run of colour must not break at it.
  [...w].forEach((ch, at) => {
    if (ch === JOINER && at > 0) out[at] = out[at - 1];
  });
  return out;
}

function isHeavyRa(real: Letter[], i: number, prev: string | null): boolean {
  const l = real[i];
  if (has(l, KASRA + '\u064D\u08F2' + IMALA)) return false;
  if (has(l, VOWELS)) return true;
  if (!has(l, SUKUN)) return false;
  const pv = real[i - 1];
  if (!pv) return false;
  // Hamzat wasl: a kasra met there is a passing one, so the ra stays heavy.
  if (pv.ch === WASLA) return true;
  if (has(pv, FATHA + DAMMA)) return true;
  const nx = real[i + 1];
  // Kasra before, but a heavy letter after it in the same word (mirsad, qirtas).
  return !!nx && HEAVY.includes(nx.ch) && !has(nx, KASRA + '\u08F2\u064D');
}

/**
 * A ra stopped on loses its own vowel, so what comes before it decides: light after
 * a yeh or a kasra (qadir, mustamirr, dhikr), heavy after anything else (an-nar,
 * as-sudur, al-fajr). The printed coloured mushaf does the same.
 */
function isHeavyRaAtStop(real: Letter[], i: number): boolean {
  let j = i - 1;
  if (real[j] && real[j].ch === YEH && !has(real[j], VOWELS)) return false;
  // A letter with a sukun passes the question to the one before it.
  if (real[j] && has(real[j], SUKUN)) j--;
  return !has(real[j], KASRA) || has(real[j], DAGGER);
}

const firstOf = (pi: number) =>
  LIVE_PAGES[pi]?.flatMap((l) => (l.type === 'text' ? l.words : []))[0];
const lastOf = (pi: number) =>
  LIVE_PAGES[pi]?.flatMap((l) => (l.type === 'text' ? l.words : [])).at(-1);

/** Every word of page `pi` (0-based) with its characters' rules, looking over the page's edges. */
export function pageRules(pi: number): Map<LiveWord, (Rule | null)[]> {
  const words = LIVE_PAGES[pi].flatMap((l) => (l.type === 'text' ? l.words : []));
  const all = [lastOf(pi - 1), ...words, firstOf(pi + 1)];
  const out = new Map<LiveWord, (Rule | null)[]>();
  words.forEach((w, k) => {
    if (w.marker) return;
    const near = (x: LiveWord | undefined) => (x && !x.marker && x.s === w.s && x.a === w.a ? x.w : null);
    out.set(w, rulesOf(w.w, near(all[k]), near(all[k + 2])));
  });
  return out;
}

/** A whole line with no word boxes (the bismillah over a surah), spaces included. */
export function lineRules(line: string): (Rule | null)[] {
  const ws = line.split(' ');
  return ws.flatMap((w, i) => [...(i ? [null] : []), ...rulesOf(w, ws[i - 1] ?? null, ws[i + 1] ?? null)]);
}

/** Neighbouring characters of one colour, joined into runs. */
export function coloured(text: string, rules: (Rule | null)[], colour: (r: Rule | null) => string) {
  const runs: { text: string; color: string }[] = [];
  [...text].forEach((ch, i) => {
    const color = colour(rules[i] ?? null);
    const last = runs[runs.length - 1];
    if (last?.color === color) last.text += ch;
    else runs.push({ text: ch, color });
  });
  return runs;
}
