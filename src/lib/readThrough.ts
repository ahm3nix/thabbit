/**
 * Reading something through, one item at a time, and coming back to it — the
 * ruqyah for someone ill, and since 2026-10-16 the 99 Names.
 *
 * His words, about the ill du'a: "if I read it then it resets it, and it is
 * written where last time I have read". Asked what should happen, he chose:
 *
 *  - **finished → fresh**: once every item is done, the next time it is opened
 *    it starts empty — it is read again for the next person, or the next day;
 *  - **stopped half-way → carry on** from the first item not done;
 *  - **always say when it was last read**, and where it stopped.
 *
 * Pure: the meta row is one short setting, `<key>_last` =
 * `ISO instant|done/total|item` — under the backup's 1000-character cap.
 */

export type ReadMeta = { at: string; done: number; total: number; stoppedAt: string | null };

export const lastKey = (key: string) => `${key}_last`;

export function parseMeta(value: string | undefined): ReadMeta | null {
  if (!value) return null;
  const [at, frac, stoppedAt] = value.split('|');
  const [done, total] = (frac ?? '').split('/').map(Number);
  if (!at || Number.isNaN(Date.parse(at)) || !Number.isInteger(done) || !Number.isInteger(total) || total <= 0) return null;
  return { at, done: Math.max(0, Math.min(done, total)), total, stoppedAt: stoppedAt || null };
}

export function serializeMeta(m: ReadMeta): string {
  return `${m.at}|${m.done}/${m.total}|${(m.stoppedAt ?? '').replace(/\|/g, '')}`;
}

/** What opening it should do with the saved progress. */
export function openState(done: number, total: number): 'fresh' | 'resume' | 'new' {
  if (done <= 0) return 'new';
  return done >= total ? 'fresh' : 'resume';
}

/** Which of a set of numbered items are done, saved as `1,2,3`. */
export function parseDoneSet(value: string | undefined, max: number): Set<number> {
  const out = new Set<number>();
  for (const part of (value ?? '').split(',')) {
    const [a, b] = part.split('-').map(Number);
    const to = part.includes('-') ? b : a;
    if (!Number.isInteger(a) || !Number.isInteger(to) || a < 1 || to > max) continue;
    for (let n = a; n <= to; n++) out.add(n);
  }
  return out;
}

/**
 * The same set written as runs, `1-40,45` — for lists of hundreds, where the
 * plain form passes the thousand characters a backup allows one row.
 */
export function serializeRuns(done: ReadonlySet<number>): string {
  const out: string[] = [];
  const sorted = [...done].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    out.push(i === j ? String(sorted[i]) : `${sorted[i]}-${sorted[j]}`);
    i = j + 1;
  }
  let text = out.join(',');
  // Every other one of five hundred ticked: keep what fits rather than break the backup.
  while (text.length > 1000) text = text.slice(0, text.lastIndexOf(','));
  return text;
}

export function serializeDoneSet(done: ReadonlySet<number>): string {
  return [...done].sort((a, b) => a - b).join(',');
}
