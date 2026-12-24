import { dailyReadKey, latestDaily, latestTopic, parseTopicsDone, SUBJECT_LAST_KEY } from '../libraryRead';
import { DAILY_SECTIONS } from '../dailyDuas';

describe('what was read last', () => {
  it('picks the newest daily section', () => {
    const [a, b] = DAILY_SECTIONS;
    const rows: Record<string, string> = {
      [`${dailyReadKey(a.id)}_last`]: '2026-12-20T05:00:00.000Z|1/1|',
      [`${dailyReadKey(b.id)}_last`]: '2026-12-21T05:00:00.000Z|1/2|2',
    };
    expect(latestDaily((k) => rows[k])?.section).toBe(b.id);
    expect(latestDaily(() => undefined)).toBeNull();
  });

  it('reads the topic back, id 0 included', () => {
    expect(latestTopic((k) => (k === SUBJECT_LAST_KEY ? '2026-12-21T05:00:00.000Z|2/7|0' : undefined))?.topic).toBe(0);
    expect(latestTopic(() => '2026-12-21T05:00:00.000Z|2/7|')).toBeNull();
  });

  it('keeps topic ids from zero', () => {
    expect(parseTopicsDone('1-2,9')).toEqual(new Set([0, 1, 8]));
  });
});
