import { DAILY_SECTIONS } from './dailyDuas';
import { lastKey, parseDoneSet, parseMeta, type ReadMeta } from './readThrough';

/**
 * What has been read in Daily du'as and Qur'anic Subjects — the same record
 * Ruqyah and the 99 Names keep (his ask, 2026-12-22: "so when I read I know
 * what I read"), and the same way back to nothing.
 *
 *   daily_read_<section>       which du'as, by place in the section
 *   daily_read_<section>_last  when, how many, where it stopped
 *   subj_read_<topic>          which ayahs of a topic
 *   subj_read_<topic>_last
 *   subj_done_<section>        topics read to the end, kept when one is begun again
 */
export const dailyReadKey = (section: string) => `daily_read_${section}`;
export const topicReadKey = (topic: number) => `subj_read_${topic}`;
export const subjectDoneKey = (section: number) => `subj_done_${section}`;
/** The topic opened and read from most recently. */
export const SUBJECT_LAST_KEY = 'subj_last';

/** Topic ids run from 0; a done set holds numbers from 1. */
export function parseTopicsDone(value: string | undefined): Set<number> {
  return new Set([...parseDoneSet(value, 100_000)].map((n) => n - 1));
}

export function latestDaily(get: (key: string) => string | undefined): { section: string; meta: ReadMeta } | null {
  let best: { section: string; meta: ReadMeta } | null = null;
  for (const s of DAILY_SECTIONS) {
    const meta = parseMeta(get(lastKey(dailyReadKey(s.id))));
    if (meta && (!best || Date.parse(meta.at) > Date.parse(best.meta.at))) best = { section: s.id, meta };
  }
  return best;
}

/** The last topic read from, out of `subj_last` — its id is the row's third part. */
export function latestTopic(get: (key: string) => string | undefined): { topic: number; meta: ReadMeta } | null {
  const meta = parseMeta(get(SUBJECT_LAST_KEY));
  const topic = Number(meta?.stoppedAt);
  return meta && meta.stoppedAt && Number.isInteger(topic) ? { topic, meta } : null;
}
