import { DB_BOOKS, type DbBookId } from '@/lib/hadith';
import { type Lang } from '@/lib/i18n';
import { mergeScience, type ScienceFile } from '@/lib/scienceMerge';
import { foldArabic, foldLatin, isArabicScript } from '@/lib/search';

/**
 * The Qur'an subject index, فهرس مواضيع القرآن الكريم (asked for 2026-10-21:
 * "a tappable index … the whole index written out in the app — no scans").
 *
 * src/quran/gen/subjects.json is built by scripts/build-subjects.py from a
 * transcription of the 48 scanned pages, made twice and settled by eye against
 * the scan (scripts/subjects/SETTLED.md). Arabic headings are as printed; the
 * English and Urdu under them are mine and unreviewed.
 *
 * That book is all rights reserved, so the public build bundles our own index
 * instead (scripts/build-own-subjects.py), in the same shape.
 */

/** [surah, first ayah, last ayah] — a single ayah has first === last. */
export type SubjectRef = readonly [number, number, number];

type Named = { ar: string; en: string; ur: string };

/**
 * A science article (miracles-of-quran.com, 2026-10-27): its text in order,
 * a heading or paragraph in each language, and each "Quran 13:8" it cites as
 * an ayah reference that the screen draws from the bundled text.
 */
export type ArticleBlock = { h: Named } | { p: Named } | { q: SubjectRef };
export type Article = { url: string; level: string; blocks: ArticleBlock[] };

/** `id` and `key` are set where the file numbers itself; the printed index is numbered by position. */
type RawTopic = Named & { id?: number; page: number; refs: SubjectRef[]; subs: RawTopic[]; article?: Article };
type RawGroup = Named & { level: number; page: number; topics: RawTopic[] };
type RawSection = Named & { key?: number; groups: RawGroup[]; source?: string };

export type Topic = Named & {
  /** The route's id, and what its ticks are kept by: its number, or its position in the printed index. */
  id: number;
  section: number;
  /** Its group's position in the section — what a group's hadith chapters are keyed by. */
  group: number;
  /** The printed page (1–48) it is on; 0 where there is no printed index. */
  page: number;
  refs: readonly SubjectRef[];
  subs: Topic[];
  /** A sub-topic's parent, so its screen can say what it is under. */
  parent?: Topic;
  /** Set for the science articles, whose page is their text with the ayahs inline. */
  article?: Article;
};
export type Group = Named & { level: number; topics: Topic[] };
export type Section = Named & {
  index: number;
  /** What its ticks are kept by. */
  key: number;
  groups: Group[];
  topicCount: number;
  ayahCount: number;
  /** Where a section not from the printed index comes from — the science site. */
  source?: string;
};

/** The index as printed, numbered. Pure, so a test can feed it the JSON itself. */
export function indexSubjects(raw: { sections: RawSection[] }): Index {
  const topics: Topic[] = [];
  const make = (r: RawTopic, section: number, group: number, parent?: Topic): Topic => {
    const topic: Topic = {
      ar: r.ar,
      en: r.en,
      ur: r.ur,
      id: r.id ?? topics.length,
      section,
      group,
      page: r.page,
      refs: r.refs,
      subs: [],
      parent,
      ...(r.article ? { article: r.article } : null),
    };
    topics.push(topic);
    topic.subs = r.subs.map((s) => make(s, section, group, topic));
    return topic;
  };
  const sections = raw.sections.map((s, index): Section => {
    const first = topics.length;
    const groups = s.groups.map((g, gi) => ({
      ar: g.ar,
      en: g.en,
      ur: g.ur,
      level: g.level,
      topics: g.topics.map((t) => make(t, index, gi)),
    }));
    const mine = topics.slice(first);
    return {
      ar: s.ar,
      en: s.en,
      ur: s.ur,
      index,
      key: s.key ?? index,
      groups,
      topicCount: mine.filter((t) => t.refs.length).length,
      ayahCount: mine.reduce((n, t) => n + refAyahCount(t.refs), 0),
      ...(s.source ? { source: s.source } : null),
    };
  });
  return { sections, topics, byId: new Map(topics.map((t) => [t.id, t])) };
}

/** The science section's own heading; its groups are the site's categories. */
export const SCIENCE_SECTION: Named = { ar: 'العلم في القرآن', en: "Science in the Qur'an", ur: 'قرآن اور سائنس' };

/**
 * The index with the science section after it (his ask of 2026-10-27): the
 * site's articles and Dr. Zakir Naik's booklet, each subject once
 * (`mergeScience`, 2026-12-26). Appended, never interleaved, and numbered on
 * from the topics that have no number of their own, so every printed topic and
 * every article keeps the id that ticks, hadith links and routes know it by.
 */
export function withScience(raw: { sections: RawSection[] }, site: ScienceFile, booklet: ScienceFile): { sections: RawSection[] } {
  const count = (ts: RawTopic[]): number => ts.reduce((n, t) => n + (t.id === undefined ? 1 : 0) + count(t.subs), 0);
  const base = raw.sections.reduce((n, s) => n + s.groups.reduce((m, g) => m + count(g.topics), 0), 0);
  const section: RawSection = {
    ...SCIENCE_SECTION,
    key: raw.sections.filter((s) => s.key === undefined).length,
    source: site.source,
    groups: mergeScience(site, booklet).map((g) => ({
      ar: g.ar,
      en: g.en,
      ur: g.ur,
      level: 1,
      page: 0,
      topics: g.topics.map((a) => ({
        // A title without its translation yet falls back to the English.
        ar: a.ar || a.en,
        en: a.en,
        ur: a.ur || a.en,
        id: base + a.n,
        page: 0,
        refs: a.refs,
        subs: [],
        article: { url: a.url, level: a.level, blocks: a.blocks },
      })),
    })),
  };
  return { sections: [...raw.sections, section] };
}

type Index = { sections: Section[]; topics: Topic[]; byId: ReadonlyMap<number, Topic> };

let loaded: Index | undefined;

/** Loaded on first use: 300 KB of JSON nobody needs until the screen opens. */
export function subjects(): Index {
  loaded ??= indexSubjects(
    withScience(require('../quran/gen/subjects.json'), require('../quran/gen/science.json'), require('../quran/gen/naik.json')),
  );
  return loaded;
}

export type TopicRow =
  | { kind: 'ayah'; ref: { surah: number; ayah: number } }
  | { kind: 'text'; heading: boolean; n: Named; key: string };

/**
 * What a topic's page lists: its ayahs, or for an article, its text with each
 * cited ayah where the article cites it.
 */
export function topicRows(topic: Pick<Topic, 'refs' | 'article'>): TopicRow[] {
  if (!topic.article) return topicAyahs(topic.refs).map((ref) => ({ kind: 'ayah', ref }));
  const out: TopicRow[] = [];
  topic.article.blocks.forEach((b, i) => {
    if ('q' in b) for (const ref of topicAyahs([b.q])) out.push({ kind: 'ayah', ref });
    else if ('h' in b) out.push({ kind: 'text', heading: true, n: b.h, key: `b${i}` });
    else out.push({ kind: 'text', heading: false, n: b.p, key: `b${i}` });
  });
  return out;
}

/**
 * Hadith for a subject (his ask of 2026-10-27), built by
 * `scripts/build-subject-hadith.py` from `scripts/subjects/hadith_rules.py`:
 * a story's hadith found by name, and a theme's chapters in each book.
 * Found by name, not chosen by a scholar — the topic screen says so.
 */
type SubjectHadithFile = {
  /** `[book, num, surah, ayah]` quotes that ayah of the topic; `[book, num]` was found by name. */
  topics: Record<string, { ar: string; refs: ([string, string] | [string, string, number, number])[] }>;
};

export type TopicHadithRef = { book: DbBookId; num: string; quotes?: { surah: number; ayah: number } };

let hadithLinks: SubjectHadithFile | undefined;

export function subjectHadith(): SubjectHadithFile {
  hadithLinks ??= require('../quran/gen/subjectHadith.json') as SubjectHadithFile;
  return hadithLinks;
}

const isDbBookId = (b: string): b is DbBookId => (DB_BOOKS as string[]).includes(b);

/**
 * The hadith that quote a topic's ayahs or name its story or person, in the
 * books' order, each with the ayah it quotes when that is why it is here.
 */
export function topicHadithRefs(topic: Topic, file = subjectHadith()): TopicHadithRef[] {
  const entry = file.topics[String(topic.id)];
  // The heading rides along so a rebuilt index cannot hand a topic another's hadith.
  if (!entry || entry.ar !== topic.ar) return [];
  return entry.refs.flatMap(([book, num, surah, ayah]) =>
    isDbBookId(book) ? [surah != null && ayah != null ? { book, num, quotes: { surah, ayah } } : { book, num }] : [],
  );
}

export function refAyahCount(refs: readonly SubjectRef[]): number {
  return refs.reduce((n, [, a, b]) => n + b - a + 1, 0);
}

/** Every ayah a topic names, in the printed order; a range is spelled out. */
export function topicAyahs(refs: readonly SubjectRef[]): { surah: number; ayah: number }[] {
  const out: { surah: number; ayah: number }[] = [];
  const seen = new Set<string>();
  for (const [surah, a, b] of refs) {
    for (let ayah = a; ayah <= b; ayah++) {
      const k = `${surah}:${ayah}`;
      if (seen.has(k)) continue; // a surah printed twice on a line can name an ayah twice
      seen.add(k);
      out.push({ surah, ayah });
    }
  }
  return out;
}

export type HeadingLang = 'ar' | 'en' | 'ur';

/**
 * A heading as the chips ask for it — the hadith rule (2026-10-22: "if I
 * select English, English comes only, just like hadith"): each of English and
 * Urdu that is on, and the printed Arabic only when the Arabic chip is on or
 * neither of the others is. Arabic first, then English, then Urdu.
 */
export function headingLines(n: Named, langs: readonly HeadingLang[]): { lang: HeadingLang; text: string }[] {
  const out: { lang: HeadingLang; text: string }[] = [];
  const en = langs.includes('en') && !!n.en;
  const ur = langs.includes('ur') && !!n.ur;
  if (langs.includes('ar') || (!en && !ur)) out.push({ lang: 'ar', text: n.ar });
  if (en) out.push({ lang: 'en', text: n.en });
  if (ur) out.push({ lang: 'ur', text: n.ur });
  return out;
}

/** The heading's first line: what a screen is titled by. */
export function headingTitle(n: Named, langs: readonly HeadingLang[]): string {
  return headingLines(n, langs)[0]?.text ?? n.ar;
}

const digitsAr = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

/**
 * Refs as text, surah by surah: "Al-Baqarah 117, 185 · An-Nisa 26–28" or
 * "البقرة ١١٧، ١٨٥ · النساء ٢٦–٢٨". Consecutive refs in one surah share its name.
 */
export function formatRefs(refs: readonly SubjectRef[], lang: Lang, surahName: (id: number) => string): string {
  const latin = lang === 'en';
  const num = latin ? String : digitsAr;
  const comma = latin ? ', ' : '، ';
  const parts: { surah: number; ayahs: string[] }[] = [];
  for (const [s, a, b] of refs) {
    const ayah = a === b ? num(a) : `${num(a)}–${num(b)}`;
    const last = parts[parts.length - 1];
    if (last?.surah === s) last.ayahs.push(ayah);
    else parts.push({ surah: s, ayahs: [ayah] });
  }
  return parts.map((p) => `${surahName(p.surah)} ${p.ayahs.join(comma)}`).join(' · ');
}

/** Topics whose heading, in any of the three languages, holds every word of the query. */
export function findSubjects(topics: readonly Topic[], query: string): Topic[] {
  const arabic = isArabicScript(query);
  const words = (arabic ? foldArabic(query) : foldLatin(query)).split(' ').filter(Boolean);
  if (!words.length) return [];
  return topics.filter((t) => {
    const hay = arabic ? `${foldArabic(t.ar)} ${foldArabic(t.ur)}` : foldLatin(t.en);
    return words.every((w) => hay.includes(w));
  });
}
