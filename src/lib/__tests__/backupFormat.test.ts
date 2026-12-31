import {
  BACKUP_KIND,
  BACKUP_VERSION,
  DEVICE_ONLY_SETTINGS,
  MAX_CARRIED_SLIPS,
  MAX_ROWS,
  portableSettings,
  TABLE_NAMES,
  backupFileName,
  backupWarnings,
  describeBackup,
  parseBackup,
  prepareBackup,
  serializeBackup,
  upgradeTables,
  validateTables,
  type BackupTables,
} from '../backupFormat';

function validBackup(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: '2026-07-30T10:00:00.000Z',
    tables: {
      categories: [{ id: 1, name: 'Sabaq' }],
      reviews: [{ id: 1, page: 442 }, { id: 2, page: 443 }],
      pageState: [],
      memorized: [{ page: 1 }],
      settings: [{ key: 'onboarded', value: 'true' }],
    },
    ...overrides,
  });
}

describe('parseBackup — accepts a good file', () => {
  it('parses and counts every table', () => {
    const r = parseBackup(validBackup());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.counts.reviews).toBe(2);
    expect(r.counts.categories).toBe(1);
    expect(r.counts.memorized).toBe(1);
    expect(r.counts.pageState).toBe(0);
    expect(r.backup.exportedAt).toBe('2026-07-30T10:00:00.000Z');
  });

  it('accepts an older format version', () => {
    expect(parseBackup(validBackup({ version: BACKUP_VERSION - 1 })).ok).toBe(
      BACKUP_VERSION - 1 >= 0,
    );
  });

  it('tolerates a missing exportedAt', () => {
    const r = parseBackup(validBackup({ exportedAt: undefined }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.backup.exportedAt).toBe('');
  });
});

/**
 * Import wipes the user's entire history, so every one of these must be a clean
 * refusal rather than a partial restore.
 */
describe('parseBackup — refuses anything suspect', () => {
  it('rejects non-JSON', () => {
    const r = parseBackup('not json at all');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/valid JSON/i);
  });

  it('rejects an empty file', () => {
    expect(parseBackup('').ok).toBe(false);
  });

  it('rejects JSON that is not an object', () => {
    expect(parseBackup('[]').ok).toBe(false);
    expect(parseBackup('null').ok).toBe(false);
    expect(parseBackup('42').ok).toBe(false);
    expect(parseBackup('"a string"').ok).toBe(false);
  });

  it("rejects another app's JSON", () => {
    const r = parseBackup(JSON.stringify({ kind: 'some-other-app', version: 1, tables: {} }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/not a Thabbit backup/i);
  });

  /**
   * The app was renamed, and a rename must not be the thing that loses somebody
   * their history. Files written as `hifz-tracker-backup` still restore — which
   * matters most for the one exported to carry a database across the change of
   * package id, where the old app is gone by the time the file is read.
   */
  it('still restores a backup written under the old app name', () => {
    const r = parseBackup(validBackup({ kind: 'hifz-tracker-backup' }));
    expect(r.ok).toBe(true);
    // Re-stamped on the way through, so nothing downstream sees the old name.
    if (r.ok) expect(r.backup.kind).toBe(BACKUP_KIND);
  });

  it('rejects a missing or non-integer version', () => {
    expect(parseBackup(validBackup({ version: undefined })).ok).toBe(false);
    expect(parseBackup(validBackup({ version: '1' })).ok).toBe(false);
    expect(parseBackup(validBackup({ version: 1.5 })).ok).toBe(false);
  });

  it('refuses a backup from a newer app rather than mangling it', () => {
    const r = parseBackup(validBackup({ version: BACKUP_VERSION + 1 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/newer version/i);
  });

  it('rejects missing tables', () => {
    expect(parseBackup(validBackup({ tables: undefined })).ok).toBe(false);
    expect(parseBackup(validBackup({ tables: null })).ok).toBe(false);
  });

  it('names whichever table is missing', () => {
    for (const name of TABLE_NAMES) {
      const tables: Record<string, unknown[]> = {};
      for (const other of TABLE_NAMES) if (other !== name) tables[other] = [];
      const r = parseBackup(validBackup({ tables }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain(name);
    }
  });

  it('rejects a table that is not a list', () => {
    const r = parseBackup(
      validBackup({
        tables: {
          categories: {},
          reviews: [],
          pageState: [],
          memorized: [],
          settings: [],
        },
      }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/not a list/i);
  });
});

describe('upgradeTables', () => {
  const tables = (categories: unknown[]): BackupTables => ({
    categories,
    categoryRanges: [],
    reviews: [],
    pageState: [],
    memorized: [],
    settings: [],
    pageCredit: [],
    lineDays: [],
    slips: [],
    hadithCategories: [],
    hadithSpans: [],
    hadithReads: [],
  });

  it('carries a range the user chose into the tracking columns', () => {
    const out = upgradeTables(tables([{ name: "Muraja'ah", goalFrom: 582, goalTo: 604 }]), 2);
    expect(out.categories[0]).toMatchObject({ trackFrom: 582, trackTo: 604 });
  });

  it('treats the old whole-mushaf default as no range at all', () => {
    const out = upgradeTables(tables([{ name: 'Sabaq', goalFrom: 1, goalTo: 604 }]), 2);
    expect(out.categories[0]).toMatchObject({ trackFrom: null, trackTo: null });
  });

  it('leaves a range that only touches one end alone', () => {
    const out = upgradeTables(tables([{ name: 'Juz amma', goalFrom: 1, goalTo: 21 }]), 2);
    expect(out.categories[0]).toMatchObject({ trackFrom: 1, trackTo: 21 });
  });

  it('leaves a current backup exactly as it found it', () => {
    const current = tables([{ name: 'Sabaq', trackFrom: null, trackTo: null }]);
    expect(upgradeTables(current, BACKUP_VERSION)).toEqual(current);
  });

  // A v3 file still carries a goals table. There is no table left to put it in,
  // so it is neither required nor read — the rest of the file has to restore
  // around it rather than be refused for carrying it.
  it('restores a v3 file that still carries goals, leaving them behind', () => {
    const withGoals = { ...tables([{ name: 'Sabaq', trackFrom: 5, trackTo: 9 }]), goals: [{ name: 'Juz 1' }] };
    const out = upgradeTables(withGoals as BackupTables, 3);
    expect(out.categories).toEqual([{ name: 'Sabaq', trackFrom: 5, trackTo: 9 }]);
  });

  // Migration 0006's twin. A restore bypasses every migration, so the rule that
  // stops a drop-column from leaving a category nameless has to live here too.
  it('promotes the Arabic name when it is the only name the row has', () => {
    const out = upgradeTables(tables([{ name: '', nameAr: 'سبق' }]), 4);
    expect(out.categories[0]).toMatchObject({ name: 'سبق' });
  });

  it('leaves the name alone when there is a Latin one to keep', () => {
    const out = upgradeTables(tables([{ name: 'Sabaq', nameAr: 'سبق' }]), 4);
    expect(out.categories[0]).toMatchObject({ name: 'Sabaq' });
  });

  it('has nothing to promote when neither name is there', () => {
    const out = upgradeTables(tables([{ name: '   ', nameAr: '  ' }]), 4);
    expect(out.categories[0]).toMatchObject({ name: '   ' });
  });

  it('does not re-convert a row that already has tracking columns', () => {
    const out = upgradeTables(tables([{ name: 'Sabaq', goalFrom: 1, goalTo: 604, trackFrom: 5, trackTo: 9 }]), 2);
    expect(out.categories[0]).toMatchObject({ trackFrom: 5, trackTo: 9 });
  });

  it('survives a malformed row rather than throwing mid-restore', () => {
    expect(() => upgradeTables(tables([null, 'nonsense', 7]), 1)).not.toThrow();
  });

  // Migration 0009's twin. The file has the number and not the day it was
  // chosen, and there is nothing in it to recover that day from.
  it('starts an old daily target owing pages from the day of the restore', () => {
    const out = upgradeTables(tables([{ name: 'Sabaq', dailyGoal: 2 }]), 6, '2026-08-15');
    expect(out.categories[0]).toMatchObject({ dailyGoal: 2, dailyGoalFrom: '2026-08-15' });
  });

  it('gives no start day to a category with no target', () => {
    const out = upgradeTables(tables([{ name: 'Sabaq', dailyGoal: 0 }]), 6, '2026-08-15');
    expect(out.categories[0]).toMatchObject({ dailyGoalFrom: null });
  });

  it('keeps the start day a v7 file already carries', () => {
    const out = upgradeTables(
      tables([{ name: 'Sabaq', dailyGoal: 2, dailyGoalFrom: '2026-07-01' }]),
      6,
      '2026-08-15',
    );
    expect(out.categories[0]).toMatchObject({ dailyGoalFrom: '2026-07-01' });
  });

  // The restore-day argument is the one thing this module cannot work out for
  // itself. Without it the target arrives with no start day, which reads as a
  // target whose keeping has not begun — wrong, but not a debt invented out of
  // nothing.
  it('leaves the start day off when it is not told what today is', () => {
    const out = upgradeTables(tables([{ name: 'Sabaq', dailyGoal: 2 }]), 6);
    expect(out.categories[0]).not.toHaveProperty('dailyGoalFrom');
  });
});

describe('backupWarnings', () => {
  const withRows = (over: Partial<BackupTables> = {}): BackupTables => ({
    categories: [{ id: 1, name: 'Sabaq' }],
    categoryRanges: [],
    reviews: [],
    pageState: [],
    memorized: [],
    settings: [],
    pageCredit: [],
    lineDays: [],
    slips: [],
    hadithCategories: [],
    hadithSpans: [],
    hadithReads: [],
    ...over,
  });

  it('says nothing about a sound file', () => {
    expect(backupWarnings(withRows({ reviews: [{ id: 1, page: 3, categoryId: 1 }] }))).toEqual([]);
  });

  it('counts reviews filed under a category the file has lost', () => {
    const [warning, ...rest] = backupWarnings(
      withRows({
        reviews: [
          { id: 1, page: 3, categoryId: 1 },
          { id: 2, page: 4, categoryId: 9 },
          { id: 3, page: 5, categoryId: 9 },
          { id: 4, page: 6, categoryId: 12 },
        ],
      }),
    );
    expect(rest).toEqual([]);
    expect(warning).toContain('3 of 4 reviews');
    expect(warning).toContain('2 categories');
  });

  it('reads a review with no category at all as deliberate, not damage', () => {
    // `reviews.category_id` is nullable by design — history outlives whatever it
    // was filed under — so a null is not an orphan.
    expect(backupWarnings(withRows({ reviews: [{ id: 1, page: 3, categoryId: null }] }))).toEqual([]);
  });

  it('survives malformed rows rather than throwing before the confirmation', () => {
    expect(() =>
      backupWarnings(withRows({ categories: [null, 7], reviews: ['nonsense', null] })),
    ).not.toThrow();
  });
});

describe('describeBackup', () => {
  it('states what is about to be replaced', () => {
    const text = describeBackup({
      categories: 4,
      categoryRanges: 7,
      reviews: 1200,
      pageState: 500,
      memorized: 604,
      settings: 3,
      pageCredit: 0,
      lineDays: 0,
      slips: 0,
      hadithCategories: 0,
      hadithSpans: 0,
      hadithReads: 0,
    });
    expect(text).toContain('1200 reviews');
    expect(text).toContain('4 categories');
    expect(text).toContain('7 ranges');
  });
});

describe('backupFileName', () => {
  it('is dated and ends in the app’s own extension (2026-10-27)', () => {
    expect(backupFileName(new Date(2026, 6, 30))).toBe('backup-2026-07-30.taahud');
  });

  it('zero-pads', () => {
    expect(backupFileName(new Date(2026, 0, 5))).toBe('backup-2026-01-05.taahud');
  });
});

/**
 * Version 6 moved a category's range into a table of its own. Every backup
 * written before it carries the range on the category row instead — including
 * the one exported to carry a database across the package-id rename — and those
 * columns are dead, so a restore that merely wrote them would come back with
 * every category tracking the whole mushaf.
 */
describe('upgradeTables — separate ranges', () => {
  const v5 = (categories: unknown[]): BackupTables => ({
    categories,
    categoryRanges: [],
    reviews: [],
    pageState: [],
    memorized: [],
    settings: [],
    pageCredit: [],
    lineDays: [],
    slips: [],
    hadithCategories: [],
    hadithSpans: [],
    hadithReads: [],
  });

  it('turns the old columns into a range row', () => {
    const out = upgradeTables(
      v5([
        {
          id: 3,
          name: "Muraja'ah",
          trackFrom: 582,
          trackTo: 604,
          trackFromSurah: 78,
          trackFromAyah: 1,
          trackToSurah: 114,
          trackToAyah: 6,
        },
      ]),
      5,
    );
    expect(out.categoryRanges).toEqual([
      {
        categoryId: 3,
        fromPage: 582,
        toPage: 604,
        fromSurah: 78,
        fromAyah: 1,
        toSurah: 114,
        toAyah: 6,
        sortOrder: 0,
      },
    ]);
  });

  it('gives no row to a category that tracked the whole mushaf', () => {
    const out = upgradeTables(v5([{ id: 1, name: 'Sabaq', trackFrom: null, trackTo: null }]), 5);
    expect(out.categoryRanges).toEqual([]);
  });

  it('runs after the version-3 carry-over, so an old goal range still lands', () => {
    const out = upgradeTables(v5([{ id: 1, name: "Muraja'ah", goalFrom: 582, goalTo: 604 }]), 2);
    expect(out.categoryRanges).toMatchObject([{ categoryId: 1, fromPage: 582, toPage: 604 }]);
  });

  it('leaves the rows a version-6 file brought of its own alone', () => {
    const rows = [{ categoryId: 1, fromPage: 1, toPage: 21, sortOrder: 0 }];
    const out = upgradeTables({ ...v5([{ id: 1, name: 'Sabaq' }]), categoryRanges: rows }, 6);
    expect(out.categoryRanges).toBe(rows);
  });

  it('survives rows that are not objects', () => {
    expect(() => upgradeTables(v5([null, 'nonsense', 7]), 5)).not.toThrow();
  });
});

/**
 * Row validation.
 *
 * `parseBackup` answers "is this a backup file"; these answer "is what is in it
 * something the app can hold". Until this existed the answer was never asked:
 * drizzle drops keys that are not columns but checks no values, and SQLite's
 * columns are dynamically typed, so `"page": "seventeen"` was stored quite
 * happily and came back as a wall painted from nonsense.
 *
 * Each case below is a value that would have gone straight in.
 */
const FULL_TABLES = (): BackupTables => ({
  categories: [
    {
      id: 1,
      name: 'Sabaq',
      color: '#C8A45C',
      icon: 'book',
      vision: 'memory',
      dailyGoal: 2,
      dailyGoalFrom: '2026-08-15',
      remindAt: '05:30',
      round: 1,
      roundFrom: 0,
      resumePage: 22,
      sortOrder: 0,
      countsTowardStrength: true,
      rotation: false,
      archived: false,
      createdAt: '2026-07-01 10:00:00',
    },
  ],
  categoryRanges: [{ id: 1, categoryId: 1, fromPage: 1, toPage: 21, sortOrder: 0 }],
  reviews: [
    { id: 1, page: 442, categoryId: 1, vision: 'memory', rating: 3, mistakes: 0, date: '2026-08-30' },
  ],
  pageState: [
    {
      page: 442,
      vision: 'memory',
      lastDate: '2026-08-30',
      rating: 3,
      halfLife: 10,
      reps: 1,
      lapses: 0,
      dueDate: '2026-09-09',
    },
  ],
  memorized: [{ page: 1, memorized: true, memorizedDate: '2026-07-01' }],
  settings: [{ key: 'onboarded', value: 'true' }],
  pageCredit: [{ categoryId: 1, page: 50, earned: 0.93, day: '2026-09-30', dayLines: 0.13 }],
  lineDays: [{ categoryId: 1, date: '2026-09-30', lines: 0.13 }],
  slips: [{ id: 1, categoryId: 1, vision: 'memory', page: 442, line: 7, date: '2026-10-09' }],
  hadithCategories: [
    { id: 1, name: 'Bukhari', sortOrder: 0, dailyGoal: 5, dailyGoalFrom: '2026-10-22', bookmarkBook: 'bukhari', bookmarkOrd: 12 },
  ],
  hadithSpans: [{ id: 1, categoryId: 1, book: 'bukhari', fromOrd: 1, toOrd: 7589, sortOrder: 0 }],
  hadithReads: [{ id: 1, categoryId: 1, book: 'bukhari', ord: 12, date: '2026-10-22' }],
});

/** One table replaced, everything else left valid. */
function withRows(table: keyof BackupTables, rows: unknown[]): BackupTables {
  return { ...FULL_TABLES(), [table]: rows };
}

describe('validateTables — accepts a real export', () => {
  it('passes a complete, current backup', () => {
    expect(validateTables(FULL_TABLES())).toBeNull();
  });

  it('accepts the columns an older file simply lacks', () => {
    // Optional everywhere: absent is not the same as wrong, and a version-1
    // file arrives without most of these.
    expect(
      validateTables(
        withRows('categories', [{ id: 1, name: 'Sabaq', color: '#C8A45C', icon: 'book' }]),
      ),
    ).toBeNull();
  });

  it('accepts a daily target named in lines, which is a fraction of a page', () => {
    // A line is a fifteenth of a page, so "eight lines a day" is stored as 0.53
    // in a column declared `integer`. Requiring a whole number here would have
    // refused the backup of anyone whose target was set in lines.
    for (const dailyGoal of [0.5, 0.53, 1.53]) {
      expect(
        validateTables(
          withRows('categories', [
            { id: 1, name: 'Sabaq', color: '#C8A45C', icon: 'book', dailyGoal },
          ]),
        ),
      ).toBeNull();
    }
  });

  it('still refuses a target that is not a number at all', () => {
    expect(
      validateTables(
        withRows('categories', [
          { id: 1, name: 'S', color: '#C8A45C', icon: 'book', dailyGoal: Number.NaN },
        ]),
      ),
    ).toMatch(/categories\[0\]\.dailyGoal/);
  });

  it('accepts booleans stored as 0 and 1', () => {
    // SQLite has no boolean type, so a dump can carry either form.
    expect(
      validateTables(
        withRows('categories', [
          { id: 1, name: 'Sabaq', color: '#C8A45C', icon: 'book', rotation: 1, archived: 0 },
        ]),
      ),
    ).toBeNull();
  });
});

describe('validateTables — refuses what the app cannot store', () => {
  const bad = (table: keyof BackupTables, row: unknown) => validateTables(withRows(table, [row]));
  const review = (patch: Record<string, unknown>) => ({
    ...(FULL_TABLES().reviews[0] as Record<string, unknown>),
    ...patch,
  });

  it('rejects a page number past the end of the mushaf', () => {
    expect(bad('reviews', review({ page: 605 }))).toMatch(/reviews\[0\]\.page/);
  });

  it('rejects a page that is a string', () => {
    // The one SQLite would have accepted without a murmur.
    expect(bad('reviews', review({ page: '442' }))).toMatch(/reviews\[0\]\.page/);
  });

  it('rejects a vision that is neither of the two', () => {
    expect(bad('reviews', review({ vision: 'purple' }))).toMatch(/reviews\[0\]\.vision/);
  });

  it('rejects a rating outside 1-3', () => {
    expect(bad('reviews', review({ rating: 99 }))).toMatch(/reviews\[0\]\.rating/);
  });

  it('rejects a date that is not a date', () => {
    expect(bad('reviews', review({ date: 'yesterday' }))).toMatch(/reviews\[0\]\.date/);
  });

  it('rejects a colour that is not a colour', () => {
    // `relativeLuminance` parses this with parseInt; a non-hex value makes every
    // contrast decision in the theme NaN.
    expect(bad('categories', { id: 1, name: 'S', color: 'chartreuse', icon: 'book' })).toMatch(
      /categories\[0\]\.color/,
    );
  });

  it('rejects a reminder time that could never fire', () => {
    expect(
      bad('categories', { id: 1, name: 'S', color: '#C8A45C', icon: 'book', remindAt: '99:99' }),
    ).toMatch(/categories\[0\]\.remindAt/);
  });

  it('takes several reminder times, and refuses one bad one among them', () => {
    expect(bad('categories', { id: 1, name: 'S', color: '#C8A45C', icon: 'book', remindAt: '07:00,13:30' })).toBeNull();
    expect(
      bad('categories', { id: 1, name: 'S', color: '#C8A45C', icon: 'book', remindAt: '07:00,25:00' }),
    ).toMatch(/categories\[0\]\.remindAt/);
  });

  it('takes weekdays, and refuses a day that does not exist', () => {
    expect(bad('categories', { id: 1, name: 'S', color: '#C8A45C', icon: 'book', days: '5' })).toBeNull();
    expect(bad('categories', { id: 1, name: 'S', color: '#C8A45C', icon: 'book', days: '0,5' })).toBeNull();
    expect(bad('categories', { id: 1, name: 'S', color: '#C8A45C', icon: 'book', days: '7' })).toMatch(
      /categories\[0\]\.days/,
    );
  });

  it('rejects a name long enough to be an attack rather than a name', () => {
    expect(
      bad('categories', { id: 1, name: 'x'.repeat(5000), color: '#C8A45C', icon: 'book' }),
    ).toMatch(/categories\[0\]\.name/);
  });

  it('rejects a half-life that is not a usable number', () => {
    // Every due date in the app is computed from this one float.
    const row = { ...(FULL_TABLES().pageState[0] as Record<string, unknown>), halfLife: 0 };
    expect(bad('pageState', row)).toMatch(/pageState\[0\]\.halfLife/);
  });

  it('rejects a row that is not a row', () => {
    expect(bad('reviews', 'just a string')).toMatch(/reviews\[0\] is not a row/);
    expect(bad('reviews', null)).toMatch(/reviews\[0\] is not a row/);
  });

  it('names the offending row, not just the table', () => {
    const rows = [FULL_TABLES().reviews[0], review({ page: 0 })];
    expect(validateTables(withRows('reviews', rows))).toMatch(/reviews\[1\]\.page/);
  });
});

describe('prepareBackup — parse, convert, then check, in that order', () => {
  const file = (tables: Partial<BackupTables> & Record<string, unknown>, version = BACKUP_VERSION) =>
    JSON.stringify({
      kind: BACKUP_KIND,
      version,
      exportedAt: '2026-09-04T10:00:00.000Z',
      tables: { ...FULL_TABLES(), ...tables },
    });

  it('accepts a current file and hands back the converted rows', () => {
    const r = prepareBackup(file({}), '2026-09-04');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.counts.reviews).toBe(1);
    expect(r.tables.categories).toHaveLength(1);
  });

  it('refuses a file with an unstorable row', () => {
    const r = prepareBackup(file({ reviews: [{ page: 'x', vision: 'memory', rating: 3, date: '2026-08-30' }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/reviews\[0\]\.page/);
  });

  it('still refuses a file that is not a backup at all', () => {
    const r = prepareBackup('{"kind":"something-else"}');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/not a Thabbit backup/);
  });

  /**
   * The ordering bug this function exists to prevent.
   *
   * Before version 5 a category's only name could be the Arabic one, and
   * `upgradeTables` promotes it into `name`. Validating the raw rows would see a
   * category with no name and refuse a backup that is perfectly good — turning a
   * safety check into the thing that loses the user their data.
   */
  it('validates the converted rows, so an old file is not rejected for its old shape', () => {
    const old = prepareBackup(
      file(
        { categories: [{ id: 1, nameAr: 'سبق', name: '', color: '#C8A45C', icon: 'book' }] },
        4,
      ),
      '2026-09-04',
    );
    expect(old.ok).toBe(true);
    if (old.ok) {
      expect((old.tables.categories[0] as Record<string, unknown>).name).toBe('سبق');
    }
  });
});

describe('lines in a backup', () => {
  it('restores a file from before they were carried, with none', () => {
    const old = JSON.stringify({ kind: BACKUP_KIND, version: BACKUP_VERSION, exportedAt: '', tables: { ...FULL_TABLES(), pageCredit: undefined, lineDays: undefined } });
    const r = prepareBackup(old);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.tables.pageCredit).toEqual([]);
      expect(r.tables.lineDays).toEqual([]);
    }
  });

  it('refuses a credit over a whole page, or a day of lines that is not a date', () => {
    expect(validateTables(withRows('pageCredit', [{ categoryId: 1, page: 50, earned: 1.5 }]))).toMatch(/earned/);
    expect(validateTables(withRows('lineDays', [{ categoryId: 1, date: 'yesterday', lines: 0.2 }]))).toMatch(/date/);
  });
});

describe('slips in a backup', () => {
  it('turns an older file\'s counts into slips, and zeroes the counts', () => {
    const old = { ...FULL_TABLES(), slips: undefined, reviews: [
      { id: 1, page: 476, categoryId: 1, vision: 'memory', rating: null, mistakes: 2, date: '2026-10-01' },
      { id: 2, page: 477, categoryId: 1, vision: 'memory', rating: null, mistakes: 0, date: '2026-10-02' },
    ] };
    const r = prepareBackup(JSON.stringify({ kind: BACKUP_KIND, version: BACKUP_VERSION, exportedAt: '', tables: old }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tables.slips).toEqual([
      { categoryId: 1, vision: 'memory', page: 476, line: null, date: '2026-10-01' },
      { categoryId: 1, vision: 'memory', page: 476, line: null, date: '2026-10-01' },
    ]);
    expect(r.tables.reviews.map((x) => (x as { mistakes: number }).mistakes)).toEqual([0, 0]);
  });

  it('keeps a file\'s own slips as they are', () => {
    const r = prepareBackup(JSON.stringify({ kind: BACKUP_KIND, version: BACKUP_VERSION, exportedAt: '', tables: FULL_TABLES() }));
    expect(r.ok && r.tables.slips).toEqual(FULL_TABLES().slips);
  });

  it('refuses a slip on a line the page does not have', () => {
    expect(validateTables(withRows('slips', [{ vision: 'memory', page: 50, line: 16, date: '2026-10-09' }]))).toMatch(/line/);
  });
});

describe('hadith tracking in a backup', () => {
  it('keeps a file\'s hadith tracking as it is', () => {
    const r = prepareBackup(JSON.stringify({ kind: BACKUP_KIND, version: BACKUP_VERSION, exportedAt: '', tables: FULL_TABLES() }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tables.hadithCategories).toEqual(FULL_TABLES().hadithCategories);
    expect(r.tables.hadithSpans).toEqual(FULL_TABLES().hadithSpans);
    expect(r.tables.hadithReads).toEqual(FULL_TABLES().hadithReads);
  });

  it('restores a file from before it with none', () => {
    const old = { ...FULL_TABLES(), hadithCategories: undefined, hadithSpans: undefined, hadithReads: undefined };
    const r = prepareBackup(JSON.stringify({ kind: BACKUP_KIND, version: BACKUP_VERSION, exportedAt: '', tables: old }));
    expect(r.ok && [r.tables.hadithCategories, r.tables.hadithSpans, r.tables.hadithReads]).toEqual([[], [], []]);
  });

  it('refuses a book the app does not have, a span run backwards, a read that is not a day', () => {
    expect(validateTables(withRows('hadithSpans', [{ categoryId: 1, book: 'kafi', fromOrd: 1, toOrd: 9 }]))).toMatch(/book/);
    expect(validateTables(withRows('hadithSpans', [{ categoryId: 1, book: 'muslim', fromOrd: 9, toOrd: 1 }]))).toMatch(/toOrd/);
    expect(validateTables(withRows('hadithReads', [{ categoryId: 1, book: 'muslim', ord: 3, date: 'today' }]))).toMatch(/date/);
  });
});

describe('settings that belong to the phone, or cannot be stored', () => {
  const { DEVICE_ONLY_SETTINGS, portableSettings } = jest.requireActual('../backupFormat') as typeof import('../backupFormat');
  const withSettings = (settings: unknown[]) =>
    JSON.stringify({ kind: BACKUP_KIND, version: BACKUP_VERSION, exportedAt: '', tables: { ...FULL_TABLES(), settings } });

  it('restores a file whose downloaded-language list grew past the cap (found 2026-10-16)', () => {
    const packs = JSON.stringify({ quran: Array.from({ length: 12 }, (_, i) => ({ id: `x-${i}-long-edition-name`, language: 'Bengali', author: 'Somebody Long', rtl: false })), hadith: [] });
    expect(packs.length).toBeGreaterThan(1000);
    const r = prepareBackup(withSettings([{ key: 'langpacks', value: packs }, { key: 'theme', value: 'light' }]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tables.settings).toEqual([{ key: 'theme', value: 'light' }]);
    // A device-only row is not "dropped" — it was never the file's to give.
    expect(r.dropped).toEqual([]);
  });

  it('drops and names an over-long setting instead of refusing the reading', () => {
    const r = prepareBackup(withSettings([{ key: 'fav_folders', value: 'x'.repeat(1200) }, { key: 'theme', value: 'dark' }]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dropped).toEqual(['fav_folders']);
    expect(r.tables.reviews).toHaveLength(1);
  });

  it('keeps device-only settings out of an export', () => {
    expect(DEVICE_ONLY_SETTINGS).toContain('langpacks');
    expect(portableSettings([{ key: 'langpacks', value: '{}' }, { key: 'intro_full_day', value: '2026-10-16' }, { key: 'theme', value: 'x' }])).toEqual([
      { key: 'theme', value: 'x' },
    ]);
  });

  it('still refuses a malformed review', () => {
    const tables = { ...FULL_TABLES(), reviews: [{ id: 'nope' }] };
    const r = prepareBackup(JSON.stringify({ kind: BACKUP_KIND, version: BACKUP_VERSION, exportedAt: '', tables }));
    expect(r.ok).toBe(false);
  });
});

describe('serializeBackup: the packed form', () => {
  const review = (i: number, over = {}) => ({
    id: i, page: (i % 604) + 1, categoryId: 1, vision: 'memory', rating: null, mistakes: 0, seconds: null,
    date: '2026-12-27', earlier: false, note: null, createdAt: '2026-12-27 05:00:00', ...over,
  });
  const backup = (reviews: unknown[]) => ({
    kind: BACKUP_KIND, version: BACKUP_VERSION, exportedAt: '2026-12-27T00:00:00.000Z',
    tables: { ...FULL_TABLES(), reviews } as BackupTables,
  }) as const;

  it('gives back every value of every table', () => {
    const b = backup([review(1), review(2, { rating: 2, note: 'a "quoted" ملاحظة', earlier: true }), review(3, { categoryId: null })]);
    const r = parseBackup(serializeBackup(b));
    expect(r.ok && r.backup).toEqual(b);
    expect(r.ok && r.counts.reviews).toBe(3);
  });

  it('handles an empty log, a single row and rows with different keys', () => {
    for (const rows of [[], [review(1)], [review(1), { id: 2, page: 5 }]]) {
      const r = parseBackup(serializeBackup(backup(rows)));
      expect(r.ok && r.backup.tables.reviews).toEqual(rows);
    }
  });

  it('is under half the size of the old form', () => {
    const b = backup(Array.from({ length: 2000 }, (_, i) => review(i + 1, { date: `2026-12-${10 + (i % 20)}` })));
    expect(serializeBackup(b).length).toBeLessThan(JSON.stringify(b).length / 2);
  });

  it('still reads a file from before it', () => {
    const old = { ...backup([review(1), review(2)]), version: 9 };
    const r = parseBackup(JSON.stringify(old));
    expect(r.ok && r.backup).toEqual(old);
  });

  it('refuses a packed table that is damaged, rather than guessing', () => {
    const b = JSON.parse(serializeBackup(backup([review(1), review(2)])));
    const broken = (t: unknown) => parseBackup(JSON.stringify({ ...b, tables: { ...b.tables, reviews: t } })).ok;
    const t = b.tables.reviews;
    expect(broken(t)).toBe(true);
    expect(broken({ ...t, rows: [t.rows[0].slice(1)] })).toBe(false);
    expect(broken({ ...t, rows: [5] })).toBe(false);
    expect(broken({ ...t, columns: undefined })).toBe(false);
    expect(broken({ ...t, columns: ['__proto__', ...t.columns.slice(1)] })).toBe(false);
    expect(broken({ ...t, same: [] })).toBe(false);
  });
});

describe('a small file that asks for a great deal', () => {
  const file = (tables: Record<string, unknown>) =>
    JSON.stringify({ kind: BACKUP_KIND, version: BACKUP_VERSION, tables: { ...JSON.parse(validBackup()).tables, ...tables } });

  it('is refused before its rows are built, however they are packed', () => {
    const rows = Array.from({ length: MAX_ROWS + 1 }, () => []);
    const r = parseBackup(file({ reviews: { columns: [], same: { id: 1, page: 5 }, rows } }));
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/more rows/) });
  });

  it('counts the rows of every table together', () => {
    const half = Array.from({ length: MAX_ROWS / 2 + 1 }, () => 0);
    expect(parseBackup(file({ reviews: half, pageState: half })).ok).toBe(false);
  });

  it('turns old slip counts into only so many rows', () => {
    const { tables } = JSON.parse(validBackup());
    const reviews = Array.from({ length: 200 }, (_, i) => ({
      id: i + 1, page: 5, vision: 'memory', rating: 3, date: '2026-10-01', mistakes: 1000,
    }));
    expect(upgradeTables({ ...tables, reviews, slips: [] }, BACKUP_VERSION).slips).toHaveLength(MAX_CARRIED_SLIPS);
  });
});

it('the mark of this phone’s own safety copy never leaves it', () => {
  // The name in src/db/snapshot.ts, which cannot be loaded here.
  expect(DEVICE_ONLY_SETTINGS).toContain('snapshot_before_migration');
  expect(portableSettings([{ key: 'snapshot_before_migration' }, { key: 'theme' }])).toEqual([{ key: 'theme' }]);
});
