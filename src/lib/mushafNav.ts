/**
 * Jump targets for the reader: "take me to Al-Kahf", "take me to juz 16".
 *
 * `mushaf.ts` already owns the page↔juz layout and the page labels; this module
 * adds only the surah→page direction, which nothing needed until there was a
 * mushaf to open. Derived from the same bundled `assets/pages.json`, so it stays
 * offline and needs no second source of truth.
 */
import { pageInfo, TOTAL_PAGES, type SurahRange } from './mushaf';

export const SURAH_COUNT = 114;

export type SurahEntry = {
  id: number;
  name: string;
  nameAr: string;
  /** First mushaf page on which this surah appears. */
  page: number;
};

/**
 * All 114 surahs in revelation-order-of-the-mushaf (i.e. by id), each with the
 * page it opens on.
 *
 * Built once at module load by walking the pages in order and keeping the first
 * sighting of each surah. Walking forwards rather than looking for `from === 1`
 * means a surah whose opening ayah shares a page with the previous surah still
 * resolves, and it cannot silently miss a surah.
 */
export const SURAHS: readonly SurahEntry[] = (() => {
  const found = new Map<number, SurahEntry>();
  for (let page = 1; page <= TOTAL_PAGES; page++) {
    for (const s of pageInfo(page)?.surahs ?? []) {
      if (!found.has(s.id)) found.set(s.id, { id: s.id, name: s.name, nameAr: s.nameAr, page });
    }
  }
  return [...found.values()].sort((a, b) => a.id - b.id);
})();

export function surahEntry(id: number): SurahEntry | undefined {
  return SURAHS.find((s) => s.id === id);
}

/** First page of a surah, or page 1 for an unknown id. */
export function pageOfSurah(id: number): number {
  return surahEntry(id)?.page ?? 1;
}

/**
 * Last mushaf page each surah reaches, built the same way `SURAHS` is built —
 * by walking the pages and keeping the last sighting.
 */
const SURAH_LAST_PAGE: ReadonlyMap<number, number> = (() => {
  const last = new Map<number, number>();
  for (let page = 1; page <= TOTAL_PAGES; page++) {
    for (const s of pageInfo(page)?.surahs ?? []) last.set(s.id, page);
  }
  return last;
})();

/**
 * The stretch of mushaf a surah occupies, both ends included.
 *
 * The ends are shared, not exclusive: a surah that begins halfway down a page
 * still counts that whole page, because a page is the smallest thing this app
 * can record. Undefined for an id that is not a surah.
 */
export function surahPages(id: number): { from: number; to: number } | undefined {
  const from = surahEntry(id)?.page;
  const to = SURAH_LAST_PAGE.get(id);
  return from === undefined || to === undefined ? undefined : { from, to };
}

/**
 * The pages covered by "surah A through surah B" — the way a range is actually
 * spoken ("I'm doing Al-Fatihah to Yunus"), rather than as two ayah references.
 *
 * Tolerant of the two ends arriving backwards, for the same reason
 * `resolveRange` is: a range typed the wrong way round is a range, not an
 * error. Null only when an id is not a surah at all.
 */
export function pagesOfSurahRange(
  fromSurah: number,
  toSurah: number,
): { fromPage: number; toPage: number } | null {
  const a = surahPages(fromSurah);
  const b = surahPages(toSurah);
  if (!a || !b) return null;
  return { fromPage: Math.min(a.from, b.from), toPage: Math.max(a.to, b.to) };
}

/**
 * The surahs a page range covers exactly, or null when it does not line up with
 * whole surahs.
 *
 * The inverse of `pagesOfSurahRange`, and it exists so a range entered as
 * surahs can be *read back* as surahs. Only pages are stored — they are what
 * reviews are made of — so without this, reopening "Al-Fatihah → Yunus" would
 * show "Page 1 → 221" and quietly lose the terms the user chose.
 *
 * **The widest reading wins**, at both ends. In juz 30 several short surahs
 * share a page, so the same pages can be described more than one way: pages
 * 582–589 are equally "An-Naba → Al-Mutaffifin" and "An-Naba → Al-Inshiqaq".
 * The pages are identical either way, and naming every surah those pages
 * actually contain is the reading that cannot mislead.
 */
export function surahRangeOfPages(
  fromPage: number,
  toPage: number,
): { fromSurah: number; toSurah: number } | null {
  let from: number | null = null;
  let to: number | null = null;
  for (let id = 1; id <= SURAH_COUNT; id++) {
    const span = surahPages(id);
    if (!span) continue;
    // The first surah opening on that page, and the last one ending on this one:
    // short surahs share pages, and the widest reading is the one that round-trips.
    if (from === null && span.from === fromPage) from = id;
    if (span.to === toPage) to = id;
  }
  return from === null || to === null || to < from ? null : { fromSurah: from, toSurah: to };
}

/**
 * The surah a reader would say they are "in" on this page — the one occupying
 * the most ayat of it, not merely the first listed. On a page that ends one
 * surah and opens the next, the header should name whichever dominates.
 */
export function primarySurah(page: number): SurahRange | undefined {
  const surahs = pageInfo(page)?.surahs;
  if (!surahs?.length) return undefined;
  return surahs.reduce((best, s) => (s.to - s.from > best.to - best.from ? s : best));
}

/** Short header label, e.g. "Al-Kahf · Juz 16". */
export function readerHeading(page: number): string {
  const info = pageInfo(page);
  if (!info) return '';
  const surah = primarySurah(page);
  return surah ? `${surah.name} · Juz ${info.juz}` : `Juz ${info.juz}`;
}

/** Clamps any page-ish number into 1..604 so a jump can never land off-mushaf. */
export function clampPage(page: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(TOTAL_PAGES, Math.max(1, Math.round(page)));
}

/**
 * Last ayah of each surah, built by taking the highest ayah the surah reaches on
 * any page. `pages.json` is the only ayah-level source bundled, so this is
 * derived rather than tabulated — one source of truth, and it cannot drift.
 */
const AYAH_COUNTS: ReadonlyMap<number, number> = (() => {
  const max = new Map<number, number>();
  for (let page = 1; page <= TOTAL_PAGES; page++) {
    for (const s of pageInfo(page)?.surahs ?? []) {
      max.set(s.id, Math.max(max.get(s.id) ?? 0, s.to));
    }
  }
  return max;
})();

/** Number of ayat in a surah, or 0 for an unknown id. */
export function ayahCount(surahId: number): number {
  return AYAH_COUNTS.get(surahId) ?? 0;
}

export function isValidAyah(surahId: number, ayah: number): boolean {
  const n = ayahCount(surahId);
  return n > 0 && Number.isInteger(ayah) && ayah >= 1 && ayah <= n;
}

/**
 * How many ayat lie between two references, both ends included.
 *
 * A range typed as "Al-Baqarah 1 → 286" is held in the user's head as 286
 * ayahs, not as the 48 pages it happens to occupy, so tracking says both back:
 * the ayahs because that is what was asked for, the pages because that is what
 * progress and pace are counted in. Returns 0 for a reference that is not real
 * or a range given backwards, which the caller reads as "cannot say" and falls
 * back to pages alone.
 */
export function ayahSpan(
  fromSurah: number,
  fromAyah: number,
  toSurah: number,
  toAyah: number,
): number {
  if (!isValidAyah(fromSurah, fromAyah) || !isValidAyah(toSurah, toAyah)) return 0;
  if (toSurah < fromSurah || (toSurah === fromSurah && toAyah < fromAyah)) return 0;
  if (fromSurah === toSurah) return toAyah - fromAyah + 1;

  // The tail of the first surah, every surah wholly inside, then the head of the
  // last. Walking ids rather than pages keeps this independent of the mushaf
  // print — an ayah split across a page break is still one ayah.
  let total = ayahCount(fromSurah) - fromAyah + 1;
  for (let id = fromSurah + 1; id < toSurah; id++) total += ayahCount(id);
  return total + toAyah;
}

/**
 * Every (surah, ayah) → page, flattened once at module load.
 *
 * A page lists each surah on it with the ayah range it covers, so expanding
 * those ranges gives a direct lookup. ~6,236 entries; building the map costs a
 * single pass and turns every later lookup into a hash hit, which matters
 * because the Today screen resolves one per category on every render.
 */
const AYAH_PAGES: ReadonlyMap<string, number> = (() => {
  const map = new Map<string, number>();
  for (let page = 1; page <= TOTAL_PAGES; page++) {
    for (const s of pageInfo(page)?.surahs ?? []) {
      for (let a = s.from; a <= s.to; a++) {
        // First sighting wins: an ayah split across a page break belongs to the
        // page it starts on, which is the page a reader would name.
        const key = `${s.id}:${a}`;
        if (!map.has(key)) map.set(key, page);
      }
    }
  }
  return map;
})();

/**
 * Ayat per page, averaged over the whole mushaf.
 *
 * The only honest bridge there is between the unit the app counts in and the
 * unit a lot of people plan in. A review is a page — nothing finer is recorded
 * — so "five ayat a day" can never be a target the app measures; it can only be
 * a rounded restatement of a target in pages, and it is labelled as one
 * wherever it appears. Derived from `AYAH_PAGES` rather than tabulated, so it
 * cannot drift from the bundled mushaf.
 */
export const AYAHS_PER_PAGE = AYAH_PAGES.size / TOTAL_PAGES;

/**
 * The mushaf page an ayah sits on, or `undefined` if the reference is not real.
 *
 * Page-accurate only. The bundled mushaf pages are scans with no text layer and
 * no ayah coordinates, so nothing can point at the line itself.
 */
export function pageOfAyah(surahId: number, ayah: number): number | undefined {
  return AYAH_PAGES.get(`${surahId}:${ayah}`);
}

/** "Al-Baqarah 142" — how a bookmark reads on a card. */
export function ayahLabel(surahId: number, ayah: number): string {
  const surah = surahEntry(surahId);
  return surah ? `${surah.name} ${ayah}` : '';
}

/** Arabic side of `ayahLabel`, e.g. "البقرة ١٤٢" with Arabic-Indic digits. */
export function ayahLabelAr(surahId: number, ayah: number): string {
  const surah = surahEntry(surahId);
  if (!surah) return '';
  const digits = String(ayah).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  return `${surah.nameAr} ${digits}`;
}
