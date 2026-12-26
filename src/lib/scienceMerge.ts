import type { ArticleBlock, SubjectRef } from './subjects';

/**
 * The science articles and Dr. Zakir Naik's booklet as one collection, each
 * subject once (his ask, 2026-12-26: "make it combine … not duplicate").
 *
 * Both sources stay word for word. A booklet topic on a subject the site also
 * covers goes under that article, after a heading that says whose words they
 * are; one the site lacks stands on its own among its field's articles. Two of
 * the site's own articles repeat others and are folded in, keeping only the
 * passages the first does not have.
 */
type Named = { ar: string; en: string; ur: string };
export type ScienceTopic = Named & { url: string; level: string; refs: SubjectRef[]; blocks: ArticleBlock[] };
export type ScienceFile = { source: string; groups: (Named & { topics: ScienceTopic[] })[] };
/** `n` is the topic's place in the site's list then the booklet's: its id counts from it, and never changes. */
export type MergedTopic = ScienceTopic & { n: number };
export type MergedGroup = Named & { topics: MergedTopic[] };

/** The site's own repeats: article → the one it goes into. */
const SAME_ARTICLE: Record<string, string> = { 'String Theory': 'Seven Heavens', Mass: 'Atoms' };

/** Booklet topic (its first words) → the site's article on the same subject. */
export const SAME_SUBJECT: readonly (readonly [string, string])[] = [
  ['Creation of the Universe', 'Big Bang'],
  ['There was an Initial Gaseous Mass', 'Primordial Smoke'],
  ['The Spherical Shape of the Earth', 'Earth'],
  ['The Light of the Moon', 'Moonlight'],
  ['The Sun will Extinguish', 'Red Giant'],
  ['The Expanding Universe', 'Expanding Universe'],
  ['The Existence of Subatomic Particles', 'Atoms'],
  ['The Water Cycle', 'Water Cycle'],
  ['Winds Impregnate the Clouds', 'Cloud Seeding'],
  ['Mountains are like Pegs', 'Mountains'],
  ['Mountains Firmly Fixed', 'Asthenosphere'],
  ['Barrier between Sweet and Salt Waters', 'Halocline'],
  ['Darkness in the Depths', 'Photic Zone'],
  ['Everything made in Pairs', 'Pairs'],
  ['Animals and Birds live in Communities', 'Colonies'],
  ['The Flight of Birds', 'Soaring'],
  ['The Bee', 'Honey Bees'],
  ['Spider’s Web', 'Spider Web'],
  ['Lifestyle and Communication of Ants', 'Ants'],
  ['Honey has Healing Properties', 'Honey'],
  ['Blood Circulation and the Production of Milk', 'Milk'],
  ['Man is Created from ‘Alaq', 'Human Embryo'],
  ['Man Created from a drop emitted', 'Male Fertility'],
  ['Human Beings Created from Nutfah', 'Sperm'],
  ['Human Beings Created from Sulâlah', 'Sperm'],
  ['Man Created from Nutfatun Amshâj', 'Sperm'],
  ['Sex Determination', 'Gender'],
  ['Foetus protected by three Veils', 'Amniotic Fluid'],
  ['Embryonic Stages', 'Fetal Development'],
  ['Embryo Partly Formed', 'Fetal Development'],
  ['Sense of Hearing and Sight', 'Human Senses'],
  ['Fingerprints', 'Fingerprints'],
  ['Pain Receptors', 'Skin Nerves'],
  // Both are the booklet's own: fruits under plants.
  ['Fruits Created in Pairs', 'Plants created in Pairs, Male and Female'],
];

const NAIK: Named = { en: 'Dr. Zakir Naik', ar: 'د. ذاكر نايك', ur: 'ڈاکٹر ذاکر نائیک' };
const titled = (t: Named): Named => ({ en: `${NAIK.en}: ${t.en}`, ar: `${NAIK.ar}: ${t.ar}`, ur: `${NAIK.ur}: ${t.ur}` });

const blockKey = (b: ArticleBlock) => ('q' in b ? b.q.join(':') : 'h' in b ? b.h.en : b.p.en);

function addRefs(to: MergedTopic, refs: readonly SubjectRef[]): void {
  const have = new Set(to.refs.map(String));
  to.refs = [...to.refs, ...refs.filter((r) => !have.has(String(r)))];
}

export function mergeScience(site: ScienceFile, booklet: ScienceFile): MergedGroup[] {
  let n = 0;
  const number = (f: ScienceFile): MergedGroup[] => f.groups.map((g) => ({ ...g, topics: g.topics.map((t) => ({ ...t, n: n++ })) }));
  const groups = number(site);
  const theirs = number(booklet);
  const all = [...groups, ...theirs].flatMap((g) => g.topics);
  // The booklet's names come after, so a name both use finds the site's.
  const find = (en: string) => {
    const t = all.find((x) => x.en === en);
    if (!t) throw new Error(`no science article called ${en}`);
    return t;
  };
  const gone = new Set<MergedTopic>();

  for (const [from, to] of Object.entries(SAME_ARTICLE)) {
    if (!groups.some((g) => g.topics.some((t) => t.en === from))) continue;
    const a = find(from);
    const b = find(to);
    const have = new Set(b.blocks.map(blockKey));
    b.blocks = [...b.blocks, ...a.blocks.filter((x) => !have.has(blockKey(x)))];
    addRefs(b, a.refs);
    gone.add(a);
  }

  const leftOver: MergedGroup[] = [];
  for (const g of theirs) {
    const rest: MergedTopic[] = [];
    for (const t of g.topics) {
      const same = SAME_SUBJECT.find(([start]) => t.en.startsWith(start))?.[1];
      if (!same) {
        rest.push(t);
        continue;
      }
      const into = find(same);
      into.blocks = [...into.blocks, { h: titled(t) }, ...t.blocks];
      addRefs(into, t.refs);
    }
    if (rest.length) leftOver.push({ ...g, topics: rest });
  }

  const first: MergedGroup[] = [];
  const last: MergedGroup[] = [];
  for (const g of leftOver) {
    const field = groups.find((x) => x.en === g.en);
    if (field) field.topics = [...field.topics, ...g.topics];
    else if (g.en === 'Conclusion') last.push(g);
    // The introduction and the challenge open the section together.
    else if (first.length) first[0].topics.push(...g.topics);
    else first.push({ ...g, topics: [...g.topics] });
  }
  return [...first, ...groups, ...last].map((g) => ({ ...g, topics: g.topics.filter((t) => !gone.has(t)) }));
}
