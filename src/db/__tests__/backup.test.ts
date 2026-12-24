/**
 * The one property a restore must never get wrong: **a file that is refused
 * deletes nothing.**
 *
 * `importBackup` empties six tables and refills them. That is correct and
 * deliberate — a merge would double every review — but it means the window
 * between the delete and the last insert is the most dangerous moment in the
 * app, and the order of the checks around it is what keeps the user's history.
 * Parse, convert, validate, and only then delete. Get that order wrong and a
 * file rejected on its own contents is rejected *after* the history is gone.
 *
 * This was previously untested in either direction: nothing in the suite
 * imported `src/db/backup.ts` at all.
 *
 * **Why this mocks the database rather than using one.** `expo-sqlite` is a
 * native module and cannot be loaded under jest — requiring it fails at
 * resolution, which was checked rather than assumed. So the real database is out
 * of reach here, and what is asserted instead is the thing that does not need
 * one: whether a delete is ever issued. A genuine end-to-end restore still needs
 * a device, and is listed as such in the audit's coverage gaps.
 */
const mockDelete = jest.fn();
const mockInsert = jest.fn();

jest.mock('expo-file-system', () => ({
  File: class {
    exists = false;
    uri = 'file:///mock';
    delete() {}
    create() {}
    write() {}
    textSync() {
      return '';
    }
  },
  Paths: { document: 'file:///mock/' },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: async () => false,
  shareAsync: async () => undefined,
}));

jest.mock('../client', () => ({
  db: {
    delete: (...args: unknown[]) => {
      mockDelete(...args);
      return Promise.resolve();
    },
    insert: (...args: unknown[]) => {
      mockInsert(...args);
      return {
        values: () => ({
          onConflictDoNothing: () => Promise.resolve(),
          then: (resolve: (v: unknown) => unknown) => Promise.resolve().then(resolve),
        }),
      };
    },
    select: () => ({ from: () => Promise.resolve([]) }),
  },
  // Runs the work directly, as the real helper does when already in a
  // transaction. Rollback is SQLite's job and is not what this file is about.
  transaction: (work: () => Promise<unknown>) => work(),
}));

import { importBackup } from '../backup';

beforeEach(() => {
  mockDelete.mockClear();
  mockInsert.mockClear();
});

/** A file the app would accept, as a real export looks. */
function goodFile(): string {
  return JSON.stringify({
    kind: 'taahud-backup',
    version: 7,
    exportedAt: '2026-09-04T10:00:00.000Z',
    tables: {
      categories: [{ id: 1, name: 'Sabaq', color: '#C8A45C', icon: 'book', vision: 'memory' }],
      categoryRanges: [],
      reviews: [{ id: 1, page: 442, categoryId: 1, vision: 'memory', rating: 3, date: '2026-08-30' }],
      pageState: [],
      memorized: [],
      settings: [{ key: 'onboarded', value: 'true' }],
    },
  });
}

/** The same file with one unstorable value in it. */
function fileWith(tables: Record<string, unknown>): string {
  const parsed = JSON.parse(goodFile());
  parsed.tables = { ...parsed.tables, ...tables };
  return JSON.stringify(parsed);
}

describe('importBackup — a refused file leaves the database alone', () => {
  it('deletes nothing when the file is not JSON', async () => {
    const r = await importBackup('not json at all');
    expect(r.ok).toBe(false);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('deletes nothing when the file is another app’s', async () => {
    const r = await importBackup(JSON.stringify({ kind: 'someone-elses-backup', version: 1 }));
    expect(r.ok).toBe(false);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('deletes nothing when the file is from a newer build', async () => {
    const r = await importBackup(
      JSON.stringify({ kind: 'taahud-backup', version: 999, tables: JSON.parse(goodFile()).tables }),
    );
    expect(r.ok).toBe(false);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  /**
   * The case this file was written for. The failure is not in the file's shape —
   * it parses, it is stamped correctly, every table is a list — but in a value
   * inside it. Before row validation existed this restored, and the delete had
   * already happened by the time anything downstream noticed.
   */
  it('deletes nothing when a row carries a value the app cannot store', async () => {
    const r = await importBackup(
      fileWith({ reviews: [{ id: 1, page: 9999, vision: 'memory', rating: 3, date: '2026-08-30' }] }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/reviews\[0\]\.page/);
    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('deletes nothing when a review names a vision that does not exist', async () => {
    const r = await importBackup(
      fileWith({ reviews: [{ id: 1, page: 42, vision: 'purple', rating: 3, date: '2026-08-30' }] }),
    );
    expect(r.ok).toBe(false);
    expect(mockDelete).not.toHaveBeenCalled();
  });
});

describe('importBackup — a good file is still restored', () => {
  it('empties the tables and refills them', async () => {
    const r = await importBackup(goodFile());
    expect(r.ok).toBe(true);
    // Twelve tables are cleared: reviews, ranges, pageState, memorized, settings,
    // pageCredit, lineDays, slips, categories, and the three of hadith tracking
    // (2026-10-22). The guard above must not have made the
    // happy path a no-op. The two tables of lines are carried in files from
    // 2026-09-30 on; either way the old rows must not survive a restore — see
    // the note in `importBackup`.
    expect(mockDelete).toHaveBeenCalledTimes(12);
    expect(mockInsert.mock.calls.length).toBeGreaterThan(0);
  });
});
