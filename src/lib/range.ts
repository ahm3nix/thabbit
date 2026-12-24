import { mergeSpans, normalizeRange, type PageRange } from './bookmark';
import { type Key, type Vars } from './i18n';
import { TOTAL_JUZ, TOTAL_PAGES, pagesOfJuz } from './mushaf';
import { ayahCount, ayahLabel, ayahSpan, isValidAyah, pageOfAyah, surahEntry } from './mushafNav';

/**
 * Turning what the user named into a stretch of pages, and saying that stretch
 * back in the words they used.
 *
 * A category's range can be given four ways — surahs, ayahs, a juz span, or the
 * pages themselves — and all four end as one pair of page numbers, because a
 * page is the smallest thing a review can record. Pure, so every line the
 * tracking screen prints is testable without a database.
 *
 * Was `goalRange.ts`. Goals are gone; the range arithmetic they were built on
 * outlived them, because tracking is the same shape without the deadline.
 */

export type RangeInput =
  | { mode: 'pages'; from: number; to: number }
  | { mode: 'surahs'; fromSurah: number; toSurah: number }
  | { mode: 'juz'; fromJuz: number; toJuz: number }
  | { mode: 'ayahs'; fromSurah: number; fromAyah: number; toSurah: number; toAyah: number };

/**
 * One stretch of mushaf, as it is stored and as it is read back.
 *
 * The pages are the range; the ayah ends are display only, set for an ayah- or
 * surah-entered range and null otherwise. They exist so "from 2:141" reads back
 * as 2:141 rather than as the page it lands on, which several hundred other
 * ayat share.
 *
 * This is exactly a row of `category_ranges` minus its id, category and order —
 * one shape, so what `resolveRange` produces is what gets stored and what the
 * describers below read, with no translation step in between to get wrong.
 */
export type TrackedRange = {
  fromPage: number;
  toPage: number;
  fromSurah: number | null;
  fromAyah: number | null;
  toSurah: number | null;
  toAyah: number | null;
};

/** What `resolveRange` gives back. The same thing, named for that job. */
export type ResolvedRange = TrackedRange;

/**
 * The pages a range covers.
 *
 * Ayah entry resolves through `pageOfAyah` and then falls back to the same
 * normalisation as page entry, so "from 2:141 to 2:1" — a range typed backwards
 * — becomes the same range as typing it the right way round rather than an empty
 * one. Returns null only when an ayah, surah or juz does not exist at all, which
 * is the one case where guessing would track something the user never named.
 *
 * **A surah range is an ayah range with the ends filled in.** "Al-Fatihah to
 * Yunus" means from its first ayah to Yunus's last, so it resolves down the same
 * path rather than getting one of its own — and it reads back as surahs because
 * `wholeSurahs` recognises exactly that shape.
 *
 * **A juz range is not**, and stores nothing extra: a juz is defined as a span
 * of pages, so `juzRangeOfPages` can recognise one again from the pages alone.
 */
export function resolveRange(input: RangeInput): ResolvedRange | null {
  if (input.mode === 'juz') {
    const { fromJuz, toJuz } = input;
    if (!isJuz(fromJuz) || !isJuz(toJuz)) return null;
    const [a, b] = fromJuz <= toJuz ? [fromJuz, toJuz] : [toJuz, fromJuz];
    const first = pagesOfJuz(a);
    const last = pagesOfJuz(b);
    return {
      fromPage: first[0],
      toPage: last[last.length - 1],
      fromSurah: null,
      fromAyah: null,
      toSurah: null,
      toAyah: null,
    };
  }

  if (input.mode === 'surahs') {
    const from = surahEntry(input.fromSurah);
    const to = surahEntry(input.toSurah);
    if (!from || !to) return null;
    // Turned round first: the ends decide which surah's *last* ayah is wanted,
    // and asking for ayah 1 of the later one would give a range of nothing.
    const [a, b] = input.fromSurah <= input.toSurah ? [from.id, to.id] : [to.id, from.id];
    return resolveRange({
      mode: 'ayahs',
      fromSurah: a,
      fromAyah: 1,
      toSurah: b,
      toAyah: ayahCount(b),
    });
  }

  if (input.mode === 'pages') {
    if (!Number.isFinite(input.from) || !Number.isFinite(input.to)) return null;
    const { from, to } = normalizeRange(input.from, input.to);
    return { fromPage: from, toPage: to, fromSurah: null, fromAyah: null, toSurah: null, toAyah: null };
  }

  const { fromSurah, fromAyah, toSurah, toAyah } = input;
  if (!isValidAyah(fromSurah, fromAyah) || !isValidAyah(toSurah, toAyah)) return null;

  const a = pageOfAyah(fromSurah, fromAyah);
  const b = pageOfAyah(toSurah, toAyah);
  if (a === undefined || b === undefined) return null;

  const { from, to } = normalizeRange(a, b);
  // Keep the ayah ends attached to the page ends they produced, so a backwards
  // range reads correctly on the card too.
  const forwards = a <= b;
  return {
    fromPage: from,
    toPage: to,
    fromSurah: forwards ? fromSurah : toSurah,
    fromAyah: forwards ? fromAyah : toAyah,
    toSurah: forwards ? toSurah : fromSurah,
    toAyah: forwards ? toAyah : fromAyah,
  };
}

function isJuz(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= TOTAL_JUZ;
}

/** The stored ayah ends, in the shape the describers want, or null. */
type AyahEnds = { fromSurah: number; fromAyah: number; toSurah: number; toAyah: number };

export function ayahEnds(range: TrackedRange): AyahEnds | null {
  const { fromSurah: fs, fromAyah: fa, toSurah: ts, toAyah: ta } = range;
  if (fs === null || fa === null || ts === null || ta === null) return null;
  return { fromSurah: fs, fromAyah: fa, toSurah: ts, toAyah: ta };
}

/**
 * How many ayat a range covers, or 0 when it was not named in ayahs.
 *
 * Only ever a second line on the card. Progress and pace stay in pages, because
 * pages are what a review records — but someone who set the range as "2:1 to
 * 2:141" is owed the number they were thinking of as well as the one the app
 * counts in.
 */
export function ayahsIn(range: TrackedRange): number {
  const ends = ayahEnds(range);
  if (!ends) return 0;
  return ayahSpan(ends.fromSurah, ends.fromAyah, ends.toSurah, ends.toAyah);
}

/** A tracked range as a plain pair of pages. */
export function pagesOf(range: TrackedRange): PageRange {
  return { from: range.fromPage, to: range.toPage };
}

/** True when the range is the whole mushaf, however it came to be. */
export function isWholeMushaf(range: TrackedRange): boolean {
  return range.fromPage === 1 && range.toPage === TOTAL_PAGES;
}

/**
 * The stretches a category actually covers.
 *
 * **No ranges means the whole mushaf**, which is what a category that has not
 * committed to one means, and every screen has to agree about it — so the
 * substitution happens here rather than in each of them. Everything downstream
 * then takes a plain list of spans and never has to special-case the empty one.
 */
export function spansOf(ranges: readonly TrackedRange[]): PageRange[] {
  if (!ranges.length) return [{ from: 1, to: TOTAL_PAGES }];
  return ranges.map(pagesOf);
}

/** True when a category's ranges amount to the whole mushaf, including by having none. */
export function coversWholeMushaf(ranges: readonly TrackedRange[]): boolean {
  if (!ranges.length) return true;
  const merged = mergeSpans(spansOf(ranges));
  return merged.length === 1 && merged[0].from === 1 && merged[0].to === TOTAL_PAGES;
}

/**
 * How many ayat a category's ranges name, or 0 when none of them was named in
 * ayahs. Summed, not unioned — the count is a second line on a card rather than
 * arithmetic anything depends on, and an ayah range that overlaps another is
 * rare enough not to be worth resolving ayah by ayah.
 */
export function ayahsInAll(ranges: readonly TrackedRange[]): number {
  return ranges.reduce((n, r) => n + ayahsIn(r), 0);
}

/**
 * A category's ranges, said back in the words they were given in.
 *
 * Listed rather than summarised. Three separate stretches are three separate
 * decisions — "Al-Baqarah, An-Naml → Al-'Ankabut, An-Naba' → An-Nas" — and the
 * span from the first to the last would be one sentence describing something
 * the user never asked for. The separator comes from the catalogue because a
 * list reads differently in an Arabic line.
 */
export function describeRanges(ranges: readonly TrackedRange[], t: Translate): string {
  if (!ranges.length) return t('range.wholeMushaf');
  return ranges.map((r) => describeRange(r, t)).join(t('range.listSeparator'));
}

/**
 * The surahs a range covers whole, or null when it starts or stops mid-surah.
 *
 * "Surah 1 to surah 10" is stored as the ayah range it means — 1:1 to 10:109 —
 * so this is how it is recognised again on the way out. Anything that begins at
 * ayah 1 and ends on a surah's last ayah *is* a run of whole surahs, however it
 * was typed, and saying it in surahs is the shorter truth either way.
 */
export function wholeSurahs(range: TrackedRange): { fromSurah: number; toSurah: number } | null {
  const ends = ayahEnds(range);
  if (!ends) return null;
  if (ends.fromAyah !== 1 || ends.toAyah !== ayahCount(ends.toSurah)) return null;
  return { fromSurah: ends.fromSurah, toSurah: ends.toSurah };
}

/**
 * The juz a page range covers exactly, or null when it does not line up with
 * whole juz at both ends.
 *
 * The inverse of the `juz` branch of `resolveRange`, and the reason a juz range
 * needs no columns of its own: a juz *is* a span of pages, so the pages carry
 * the answer.
 */
export function juzRangeOfPages(
  fromPage: number,
  toPage: number,
): { fromJuz: number; toJuz: number } | null {
  let from: number | null = null;
  let to: number | null = null;
  for (let juz = 1; juz <= TOTAL_JUZ; juz++) {
    const pages = pagesOfJuz(juz);
    if (!pages.length) continue;
    if (pages[0] === fromPage) from = juz;
    if (pages[pages.length - 1] === toPage) to = juz;
  }
  return from === null || to === null || to < from ? null : { fromJuz: from, toJuz: to };
}

/**
 * How a range reads on a card: the surahs when it covers whole ones, the ayahs
 * when ayahs were typed, the juz when it is exactly juz, and the pages
 * otherwise. All are true; this is about saying it back in the terms they used.
 *
 * Order matters. The ayah ends are only ever there because the user typed them,
 * so they are asked first; juz is a fallback for a range that named none.
 */
export type Translate = (key: Key, vars?: Vars) => string;

export function describeRange(range: TrackedRange, t: Translate): string {
  if (isWholeMushaf(range)) return t('range.wholeMushaf');
  const surahs = describeSurahs(range, t);
  if (surahs !== null) return surahs;
  const ayahs = describeAyahs(range, t);
  if (ayahs !== null) return ayahs;
  const pages = pagesOf(range);
  const juz = juzRangeOfPages(pages.from, pages.to);
  if (juz !== null) {
    return juz.fromJuz === juz.toJuz
      ? t('range.juzOne', { juz: juz.fromJuz })
      : t('range.juz', { from: juz.fromJuz, to: juz.toJuz });
  }
  return t('range.pages', { from: pages.from, to: pages.to });
}

/**
 * The surah wording, or null when the range does not cover whole surahs.
 *
 * The arrow between the ends comes from the catalogue rather than being written
 * in here, because it points the other way in Arabic: `←` in a right-to-left
 * line is the arrow that means "onwards".
 */
function describeSurahs(range: TrackedRange, t: Translate): string | null {
  const span = wholeSurahs(range);
  if (!span) return null;
  const from = surahEntry(span.fromSurah)?.name;
  const to = surahEntry(span.toSurah)?.name;
  if (!from || !to) return null;
  return from === to ? t('range.allOf', { surah: from }) : t('range.arrow', { from, to });
}

/** The ayah wording, or null when the range was not entered as ayahs. */
function describeAyahs(range: TrackedRange, t: Translate): string | null {
  const ends = ayahEnds(range);
  if (!ends) return null;
  return t('range.arrow', {
    from: ayahLabel(ends.fromSurah, ends.fromAyah),
    to: ayahLabel(ends.toSurah, ends.toAyah),
  });
}
