import { asmaLastLine, asmaMetaKey, asmaReadKey, isReadPart, latestRead } from '../asmaParts';

describe('asmaLastLine', () => {
  const at = '2026-11-05T07:07:00.000Z';
  const tr = (key: string, vars?: Record<string, string | number>) => `${key} ${JSON.stringify(vars)}`;

  // Two du'as read of two is that section finished, not the whole page (2026-11-08).
  it('says the section was finished, not that all of it was read in full', () => {
    const line = asmaLastLine({ at, done: 2, total: 2, stoppedAt: null }, '10:07 AM', '', tr);
    expect(line).toContain('asma.partFinished');
    expect(line).toContain('10:07 AM');
    expect(line).not.toContain('read.lastFinished');
  });

  it('names where a half-read section stopped', () => {
    const line = asmaLastLine({ at, done: 1, total: 2, stoppedAt: '2' }, '10:07 AM', "Du'a 2", tr);
    expect(line).toContain('read.lastStopped');
    expect(line).toContain("Du'a 2");
  });

  it('marks a stop with no item it can name', () => {
    expect(asmaLastLine({ at, done: 1, total: 2, stoppedAt: null }, '10:07 AM', '', tr)).toContain('—');
  });
});

describe('asma read parts', () => {
  it('keeps the 99 on the key it has always used', () => {
    expect(asmaReadKey('ninety')).toBe('asma_read');
    expect(asmaMetaKey('ninety')).toBe('asma_read_last');
    expect(asmaReadKey('verses')).toBe('asma_read_verses');
    expect(asmaMetaKey('loh')).toBe('asma_read_loh_last');
  });

  it('knows which parts can be read', () => {
    expect(isReadPart('reported')).toBe(true);
    expect(isReadPart('sources')).toBe(false);
    expect(isReadPart(undefined)).toBe(false);
  });

  it('finds the part read last', () => {
    const rows: Record<string, string> = {
      asma_read_last: '2026-10-20T08:00:00.000Z|40/99|41',
      asma_read_verses_last: '2026-10-21T08:00:00.000Z|2/4|',
      asma_read_loh_last: 'garbage',
    };
    expect(latestRead((k) => rows[k])).toEqual({
      part: 'verses',
      meta: { at: '2026-10-21T08:00:00.000Z', done: 2, total: 4, stoppedAt: null },
    });
    expect(latestRead(() => undefined)).toBeNull();
  });
});
