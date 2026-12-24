import { lastKey, parseMeta, type ReadMeta } from './readThrough';

/**
 * The parts of the Asma ul Husna page that can be read one by one — every
 * part but the sources, which is a table of citations, not something said.
 *
 * "asma ul husna ayah names all reported … should be read like the option
 * read 99 names one by one" (2026-10-21). Until then only the 99 had a reader.
 */
export const READ_PARTS = ['duas', 'verses', 'more', 'reported', 'loh', 'ninety'] as const;
export type ReadPart = (typeof READ_PARTS)[number];

export function isReadPart(x: unknown): x is ReadPart {
  return typeof x === 'string' && (READ_PARTS as readonly string[]).includes(x);
}

/**
 * Where a part's progress is kept. The 99 keep the key they were first read
 * under, so a reading begun before the other parts had readers carries on.
 */
export function asmaReadKey(part: ReadPart): string {
  return part === 'ninety' ? 'asma_read' : `asma_read_${part}`;
}

export function asmaMetaKey(part: ReadPart): string {
  return lastKey(asmaReadKey(part));
}

/**
 * The "last read" line for one part.
 *
 * A finished part says "this section", not the routines' "read in full": the
 * two du'as are one section of six, and "I read only two du'as but it's saying
 * last read in full" (2026-11-08) was the page claiming the whole of it.
 */
export function asmaLastLine(
  meta: ReadMeta,
  when: string,
  item: string,
  tr: (key: 'asma.partFinished' | 'read.lastStopped', vars: { when: string; item?: string }) => string,
): string {
  if (meta.done >= meta.total) return tr('asma.partFinished', { when });
  return tr('read.lastStopped', { when, item: item || '—' });
}

/** The part read most recently, for the "last read" line — null if none ever was. */
export function latestRead(get: (key: string) => string | undefined): { part: ReadPart; meta: ReadMeta } | null {
  let best: { part: ReadPart; meta: ReadMeta } | null = null;
  for (const part of READ_PARTS) {
    const meta = parseMeta(get(asmaMetaKey(part)));
    if (meta && (!best || Date.parse(meta.at) > Date.parse(best.meta.at))) best = { part, meta };
  }
  return best;
}
