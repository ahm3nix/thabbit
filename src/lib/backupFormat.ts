/**
 * Shape of the JSON backup, and validation for anything being imported.
 *
 * Kept free of database and filesystem imports so it can be unit-tested — an
 * import that silently accepts a malformed file would destroy the user's entire
 * revision history.
 */
/**
 * 2 — categories gained `vision`, a `goal_from`/`goal_to` range and the ayah
 * bookmark. A version-1 file still restores: its category rows simply omit those
 * columns, and SQLite fills in the schema defaults (memory, the whole mushaf, no
 * bookmark), which is exactly what an unconverted category should look like.
 *
 * 3 — tracking and goals split apart. Categories gained an optional
 * `trackFrom`/`trackTo` and `lastReadAt`; `goals` became standalone rows with a
 * page range and a deadline. Older files need converting rather than merely
 * defaulting, which is what `upgradeTables` below is for — see its comment.
 *
 * 4 — goals gone, absorbed into tracking. The `goals` table is dropped and
 * categories gained the four ayah columns that record how a range was named. An
 * older file still restores: its goals are ignored (there is no table left to
 * put them in) and its categories simply arrive without the ayah ends, which
 * reads back as a range named in surahs, juz or pages — true of every range any
 * build before this one could store.
 *
 * 5 — a category has one name. `name_ar` is dropped; where a row had only the
 * Arabic one, it becomes the name. An older file restores either way: a `nameAr`
 * it still carries has no column to land in and is dropped on insert.
 *
 * 6 — a category holds as many ranges as it needs, in a `categoryRanges` table
 * of their own. An older file carries its single range on the category row
 * instead, in `trackFrom`/`trackTo`; `withSeparateRanges` below turns it into
 * the row it would be today, because those columns are dead and a restore that
 * merely wrote them would come back tracking the whole mushaf.
 *
 * 7 — a daily target records the day it was chosen, so the app can say whether
 * it has been kept. An older file has the number but not the day; `withTargetStart`
 * below starts the count on the day of the restore, for the same reason migration
 * 0009 does — nobody can be behind over a stretch the app was not counting.
 *
 * 8 — ten dead columns dropped from `categories`, and `reviews.rating` made
 * nullable. **No conversion is needed in either direction.** The dropped columns
 * had not been read by anything for several versions; an older file still
 * carrying them restores fine, because drizzle builds its insert from the
 * table's own columns and a key with nowhere to land is dropped — the same way
 * version 5's `nameAr` has been handled since. And a `rating` of 3 in an older
 * file is exactly what that file meant, so it is written through unchanged; only
 * rows recorded from here on can say "nobody judged this".
 *
 * 9 — a hadith can be read again on a later day, so `hadithReads` can hold one
 * hadith on several dates. An older file restores unchanged. The number moves so
 * an older app refuses a newer file, whose repeats its one-row-per-hadith index
 * would reject half-way through.
 *
 * 10 — the tables that grow are packed: column names once, then the values. See
 * `serializeBackup`. The rows themselves are unchanged, and an older file, with
 * its rows spelled out, reads as it always did.
 */
export const BACKUP_VERSION = 10;
export const BACKUP_KIND = 'taahud-backup';

/**
 * What this file used to be stamped with, still accepted on import.
 *
 * The app was called Hifz Tracker until it was named after the hadith it is
 * built on, and a rename is no reason to stop reading someone's own data. Every
 * backup written before that is stamped `hifz-tracker-backup`, including the one
 * exported to carry a database across the package-id change — refusing those
 * would make the rename the thing that lost the pages it was supposed to keep.
 *
 * Import-only, deliberately: nothing writes this string any more, so the set of
 * files carrying it is closed and shrinks as people re-export.
 */
export const LEGACY_BACKUP_KINDS = ['hifz-tracker-backup'] as const;

export type BackupTables = {
  categories: unknown[];
  categoryRanges: unknown[];
  reviews: unknown[];
  pageState: unknown[];
  memorized: unknown[];
  settings: unknown[];
  /** Pages part-read. Optional: files before 2026-09-30 do not carry them. */
  pageCredit: unknown[];
  /** Days of lines read. Optional, likewise. */
  lineDays: unknown[];
  /** Every slip, with its line. Optional: files before 2026-10-09 kept counts on `reviews`. */
  slips: unknown[];
  /** Hadith tracking. Optional: files before 2026-10-22 have none. */
  hadithCategories: unknown[];
  hadithSpans: unknown[];
  hadithReads: unknown[];
};

export type Backup = {
  kind: typeof BACKUP_KIND;
  version: number;
  exportedAt: string;
  tables: BackupTables;
};

/**
 * The tables a file must contain to be readable. `goals` is deliberately absent:
 * it is neither required of an old file nor read out of one, so a version-3
 * backup restores with its goals quietly left behind — which is what removing
 * the feature means.
 */
export const TABLE_NAMES: (keyof BackupTables)[] = [
  'categories',
  'reviews',
  'pageState',
  'memorized',
  'settings',
];

/**
 * Tables a file may lack without being rejected.
 *
 * `categoryRanges` arrived in version 6, and every file written before it is
 * missing the key entirely. Refusing those would make the feature the thing
 * that stopped people restoring their own backups — so it reads as empty and
 * `upgradeTables` fills it from the columns the old file does carry.
 */
/*
 * `pageCredit` and `lineDays` arrived on 2026-09-30, without a version: they are
 * additive, an older file simply has none, and an older build reading a newer
 * file ignores keys it does not know. Before them a restore dropped every line
 * read — lines standing on a page, and the days they were read on, which the
 * streak now counts.
 */
// `slips` arrived on 2026-10-09 the same way; an older file's counts on its
// reviews are turned into rows by `upgradeTables`. Hadith tracking arrived on
// 2026-10-22, and an older file simply has none.
export const OPTIONAL_TABLE_NAMES: (keyof BackupTables)[] = [
  'categoryRanges',
  'pageCredit',
  'lineDays',
  'slips',
  'hadithCategories',
  'hadithSpans',
  'hadithReads',
];

/** The tables that gain rows every day, and so are packed. The rest stay readable. */
const PACKED: (keyof BackupTables)[] = ['reviews', 'lineDays', 'slips', 'hadithReads'];

/** A table with its column names said once. `same` holds the columns that never vary. */
type PackedTable = { columns: string[]; same: Record<string, unknown>; rows: unknown[][] };

/**
 * The backup as text, for writing to a file.
 *
 * A row of the log used to spell out its eleven column names every time, about
 * 178 bytes for a page read. At the user's own pace (47 pages a day) the file
 * reached the 50 MB that `readBackupFile` refuses in 17 years, and would have
 * been written, and unreadable, from then on (found 2026-12-27). Packed, every
 * value is still there.
 */
export function serializeBackup(backup: Backup): string {
  const tables: Record<string, unknown> = { ...backup.tables };
  for (const name of PACKED) tables[name] = pack(backup.tables[name]);
  return JSON.stringify({ ...backup, tables });
}

function pack(rows: unknown[]): PackedTable | unknown[] {
  const list = rows as Record<string, unknown>[];
  if (list.length === 0) return rows;
  const keys = Object.keys(list[0]);
  // Rows straight from the database all have the same columns. Any that do not
  // are written out in full, since packing would have to invent a value.
  if (list.some((r) => Object.keys(r).length !== keys.length || keys.some((k) => r[k] === undefined))) return rows;
  const varies = keys.filter((k) => list.some((r) => r[k] !== list[0][k]));
  const same = Object.fromEntries(keys.filter((k) => !varies.includes(k)).map((k) => [k, list[0][k]]));
  return { columns: varies, same, rows: list.map((r) => varies.map((k) => r[k])) };
}

const COLUMN_NAME = /^[A-Za-z][A-Za-z0-9]*$/;

/** A packed table's rows, or null if it is not a whole one. */
function unpack(value: unknown): unknown[] | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { columns, same, rows } = value as Partial<PackedTable>;
  if (!Array.isArray(columns) || !Array.isArray(rows)) return null;
  if (typeof same !== 'object' || same === null || Array.isArray(same)) return null;
  const names = [...columns, ...Object.keys(same)];
  if (!names.every((c) => typeof c === 'string' && COLUMN_NAME.test(c)) || new Set(names).size !== names.length) return null;
  const fixed = Object.entries(same);
  const out: unknown[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== columns.length) return null;
    // Assigned one by one, in one order: several times quicker than spreading `same`.
    const r: Record<string, unknown> = {};
    for (let i = 0; i < columns.length; i++) r[columns[i]] = row[i];
    for (let i = 0; i < fixed.length; i++) r[fixed[i][0]] = fixed[i][1];
    out.push(r);
  }
  return out;
}

/** Above anything the app could write: at 47 pages a day, over fifty years of them. */
export const MAX_ROWS = 1_000_000;

/** How many rows a table says it holds, packed or not, without building them. */
function rowCount(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  const rows = (value as Partial<PackedTable> | null | undefined)?.rows;
  return Array.isArray(rows) ? rows.length : 0;
}

export type ParseResult =
  | { ok: true; backup: Backup; counts: Record<keyof BackupTables, number> }
  | { ok: false; error: string };

/**
 * Parses and validates a backup file. Every failure names what's wrong, because
 * the only thing worse than a failed import is one that half-succeeds.
 */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }

  if (typeof raw !== 'object' || raw === null) {
    return { ok: false, error: 'That file does not contain a backup.' };
  }

  const obj = raw as Record<string, unknown>;

  if (
    obj.kind !== BACKUP_KIND &&
    !LEGACY_BACKUP_KINDS.includes(obj.kind as (typeof LEGACY_BACKUP_KINDS)[number])
  ) {
    return { ok: false, error: "That file is not a Thabbit backup." };
  }

  if (typeof obj.version !== 'number' || !Number.isInteger(obj.version)) {
    return { ok: false, error: 'That backup has no version number.' };
  }

  if (obj.version > BACKUP_VERSION) {
    return {
      ok: false,
      error: `That backup was made by a newer version of the app (format ${obj.version}, this build reads ${BACKUP_VERSION}).`,
    };
  }

  const tables = obj.tables;
  if (typeof tables !== 'object' || tables === null) {
    return { ok: false, error: 'That backup has no tables in it.' };
  }

  // Counted before anything is unpacked: a packed row can be three characters
  // in the file and a whole object in memory, so a small file could ask for
  // more than the phone has.
  let total = 0;
  for (const name of [...TABLE_NAMES, ...OPTIONAL_TABLE_NAMES]) total += rowCount((tables as Record<string, unknown>)[name]);
  if (total > MAX_ROWS) return { ok: false, error: 'That backup holds more rows than this app could have written.' };

  const t: Record<string, unknown> = { ...tables };
  for (const name of PACKED) {
    if (t[name] !== undefined && !Array.isArray(t[name])) t[name] = unpack(t[name]);
  }
  const counts = {} as Record<keyof BackupTables, number>;

  for (const name of [...TABLE_NAMES, ...OPTIONAL_TABLE_NAMES]) {
    const value = t[name];
    if (value === undefined) {
      if (OPTIONAL_TABLE_NAMES.includes(name)) {
        counts[name] = 0;
        continue;
      }
      return { ok: false, error: `That backup is missing its ${name} table.` };
    }
    if (!Array.isArray(value)) {
      return { ok: false, error: `The ${name} table in that backup is not a list.` };
    }
    counts[name] = value.length;
  }

  return {
    ok: true,
    backup: {
      // Normalised, not copied: a file stamped with the old name parses into a
      // backup carrying the current one, so nothing downstream has to know the
      // app was ever called anything else.
      kind: BACKUP_KIND,
      version: obj.version,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
      tables: {
        categories: t.categories as unknown[],
        categoryRanges: (t.categoryRanges as unknown[]) ?? [],
        reviews: t.reviews as unknown[],
        pageState: t.pageState as unknown[],
        memorized: t.memorized as unknown[],
        settings: t.settings as unknown[],
        pageCredit: (t.pageCredit as unknown[]) ?? [],
        lineDays: (t.lineDays as unknown[]) ?? [],
        slips: (t.slips as unknown[]) ?? [],
        hadithCategories: (t.hadithCategories as unknown[]) ?? [],
        hadithSpans: (t.hadithSpans as unknown[]) ?? [],
        hadithReads: (t.hadithReads as unknown[]) ?? [],
      },
    },
    counts,
  };
}

/** The whole mushaf, repeated here so this file stays free of other imports. */
const WHOLE_MUSHAF = { from: 1, to: 604 };

/**
 * Brings an older backup's rows up to the current shape.
 *
 * Restoring is not the same problem as migrating. A migration runs against rows
 * already in the database, where 0002's and 0006's `UPDATE`s convert them; an
 * import writes rows straight in, **bypassing every migration**, so anything an
 * old file holds has to be converted here or it is silently lost. Each step below
 * is the restore-side twin of a migration, and they run oldest first.
 *
 * Goals need nothing. Whatever version the file is, `parseBackup` never reads its
 * `goals` key and there is no table to insert them into. A `nameAr` left on an
 * old category row needs nothing either — drizzle builds an insert from the
 * table's own columns, so a key with no column is dropped on the way past.
 */
export function upgradeTables(
  tables: BackupTables,
  fromVersion: number,
  /**
   * The day of the restore, for version 7's carry-over. Optional because this
   * module holds no clock and the tests are the poorer for one: left off, an old
   * target simply arrives without a start day, which reads as a target whose
   * keeping has not begun — the safe half of the conversion.
   */
  today?: string,
): BackupTables {
  let categories = tables.categories;
  if (fromVersion < 3) categories = categories.map(withTrackingRange);
  if (fromVersion < 5) categories = categories.map(withOneName);
  if (fromVersion < 7 && today) categories = categories.map((c) => withTargetStart(c, today));
  const next = separateSlips(
    categories === tables.categories ? tables : { ...tables, categories },
  );
  // Last, and off the *converted* categories: version 3's carry-over decides
  // whether there is a range there at all, and this turns whatever it left into
  // a row of its own table.
  if (fromVersion < 6) {
    return { ...next, categoryRanges: separateRanges(next.categories) };
  }
  return next;
}

/**
 * Slip counts an older file kept on its reviews, as rows of `slips` — the
 * restore-side twin of migration 0015. Not tied to a version: the table came
 * without one, so any review still carrying a count is converted, and its count
 * zeroed so nothing reads both. A file written since has none to convert.
 */
const MAX_SLIPS_PER_REVIEW = 1000;
/** And in one file, since each count becomes that many rows. Past it, the rest are left out. */
export const MAX_CARRIED_SLIPS = 100_000;
function separateSlips(tables: BackupTables): BackupTables {
  const carried: unknown[] = [];
  let changed = false;
  const reviews = tables.reviews.map((row) => {
    const n = numberField(row, 'mistakes');
    if (n === undefined || !Number.isInteger(n) || n <= 0) return row;
    changed = true;
    const r = row as Record<string, unknown>;
    for (let i = 0; i < Math.min(n, MAX_SLIPS_PER_REVIEW) && carried.length < MAX_CARRIED_SLIPS; i++) {
      carried.push({
        categoryId: r.categoryId ?? null,
        vision: r.vision,
        page: r.page,
        line: null,
        date: r.date,
        ...(typeof r.createdAt === 'string' ? { createdAt: r.createdAt } : {}),
      });
    }
    return { ...r, mistakes: 0 };
  });
  if (!changed) return tables;
  return { ...tables, reviews, slips: [...tables.slips, ...carried] };
}

/**
 * A daily target from an older file starts owing pages on the day it is
 * restored — the restore-side twin of migration 0009.
 *
 * The file records the number and not the day it was chosen, and there is
 * nothing in it to recover that day from. Any date invented for it would hand
 * the user a debt for a stretch the app was not counting, so the count starts
 * now. A category with no target gets no start day, which is what "nothing to
 * keep" looks like.
 */
function withTargetStart(row: unknown, today: string): unknown {
  if (typeof row !== 'object' || row === null) return row;
  const c = row as Record<string, unknown>;
  if (c.dailyGoalFrom !== undefined && c.dailyGoalFrom !== null) return c;
  const target = typeof c.dailyGoal === 'number' ? c.dailyGoal : 0;
  return { ...c, dailyGoalFrom: target > 0 ? today : null };
}

/**
 * The single range an older file kept on each category row, as rows of
 * `category_ranges` — the restore-side twin of migration 0008.
 *
 * A category with nothing in `trackFrom`/`trackTo` gets no row, because that is
 * how "the whole mushaf" is stored now. Ids are left off so SQLite assigns
 * them; nothing refers to a range row, so there is nothing for an id to break.
 */
function separateRanges(categories: readonly unknown[]): unknown[] {
  const rows: unknown[] = [];
  for (const row of categories) {
    const id = numberField(row, 'id');
    const from = numberField(row, 'trackFrom');
    const to = numberField(row, 'trackTo');
    if (id === undefined || from === undefined || to === undefined) continue;
    const c = row as Record<string, unknown>;
    rows.push({
      categoryId: id,
      fromPage: from,
      toPage: to,
      fromSurah: numberField(c, 'trackFromSurah') ?? null,
      fromAyah: numberField(c, 'trackFromAyah') ?? null,
      toSurah: numberField(c, 'trackToSurah') ?? null,
      toAyah: numberField(c, 'trackToAyah') ?? null,
      sortOrder: 0,
    });
  }
  return rows;
}

/**
 * Before v3 a category's range lived in `goalFrom`/`goalTo`, which were NOT NULL
 * and defaulted to the whole mushaf.
 *
 * Same rule as migration 0002: a range the user actually chose becomes the
 * tracking range, and the old 1-604 default becomes no range at all, because that
 * is what it meant. Without this a restored "Muraja'ah, pages 582-604" comes back
 * tracking the entire Qur'an.
 */
function withTrackingRange(row: unknown): unknown {
  if (typeof row !== 'object' || row === null) return row;
  const c = row as Record<string, unknown>;
  if (c.trackFrom !== undefined || c.trackTo !== undefined) return c;

  const from = typeof c.goalFrom === 'number' ? c.goalFrom : undefined;
  const to = typeof c.goalTo === 'number' ? c.goalTo : undefined;
  const chosen =
    from !== undefined &&
    to !== undefined &&
    !(from === WHOLE_MUSHAF.from && to === WHOLE_MUSHAF.to);

  return { ...c, trackFrom: chosen ? from : null, trackTo: chosen ? to : null };
}

/**
 * Before v5 a category had two names, and the second one is now dropped.
 *
 * Same rule as migration 0006: the Arabic name is promoted only where there is
 * no Latin one to lose, which is the one case where dropping the column would
 * leave a category with no name at all. Everywhere else `name` already holds
 * what the user will recognise, and the row is left as it is — the extra key
 * goes nowhere on insert.
 */
function withOneName(row: unknown): unknown {
  if (typeof row !== 'object' || row === null) return row;
  const c = row as Record<string, unknown>;
  const name = typeof c.name === 'string' ? c.name.trim() : '';
  const nameAr = typeof c.nameAr === 'string' ? c.nameAr.trim() : '';
  if (name !== '' || nameAr === '') return c;
  return { ...c, name: nameAr };
}

/* ---------------------------------------------------------------------------
 * Row validation.
 *
 * `parseBackup` above answers "is this a backup file". This answers "is what is
 * in it something the app can actually hold", which is a different question and
 * was previously not asked at all: every row went in exactly as the file gave
 * it, and drizzle only drops keys that are not columns — it checks no types and
 * no ranges. SQLite does not check either, because its columns are dynamically
 * typed: `"page": "seventeen"` is stored quite happily in an integer column.
 *
 * So a hand-edited or hostile file could seed page numbers outside 1-604, a
 * `vision` that is neither of the two, a rating of 99, a colour that is not a
 * colour, or a date that is not a date. None of it throws. It comes back as a
 * wall painted from nonsense, forecasts computed from NaN, and reminders at
 * times that do not exist — the app looking broken, with nothing to point at.
 *
 * **These run on upgraded rows, not raw ones.** A version-4 file carries its
 * category name in `nameAr` and nothing in `name`; validating before
 * `upgradeTables` has promoted it would reject a perfectly good backup for
 * having no name. `prepareBackup` below is the one entry point that gets this
 * order right, and it is what both callers use.
 *
 * Every required field here has been NOT NULL since migration 0000, so
 * demanding them cannot reject a genuine export of any vintage.
 * ------------------------------------------------------------------------- */

/** `YYYY-MM-DD`, the shape every date column in this app is written in. */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** `H:MM` or `HH:MM`, matching `parseReminderTime` in `reminderTime.ts`. */
const TIME_RE = /^(\d{1,2}):(\d{2})$/;
/** Weekdays as `Date.getDay()` counts them, comma-separated: "5", "0,5". */
const DAYS_RE = /^[0-6](,[0-6]){0,6}$/;
/** `#RRGGBB` or `RRGGBB` — what `relativeLuminance` in `contrast.ts` can read. */
const HEX_RE = /^#?[0-9a-fA-F]{6}$/;

const TOTAL_PAGES = WHOLE_MUSHAF.to;
/** Generous, and only a ceiling: a guard against a megabyte in a text column. */
const MAX_TEXT = 1000;

function isInt(v: unknown, lo: number, hi: number): boolean {
  return typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
}

/** A number in range that is allowed to be fractional, but never NaN. */
function isFraction(v: unknown, lo: number, hi: number): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
}

/** Absent or null — the shape an optional column arrives in. */
function isBlank(v: unknown): boolean {
  return v === undefined || v === null;
}

function isText(v: unknown): boolean {
  return typeof v === 'string' && v.length <= MAX_TEXT;
}

/** SQLite has no boolean, so a backup may carry either form. */
function isBool(v: unknown): boolean {
  return typeof v === 'boolean' || v === 0 || v === 1;
}

/** One field's complaint, or null when it is fine. */
type Check = [field: string, ok: boolean];

function firstFailure(row: unknown, table: string, index: number, checks: (c: Record<string, unknown>) => Check[]): string | null {
  if (typeof row !== 'object' || row === null || Array.isArray(row)) {
    return `${table}[${index}] is not a row.`;
  }
  const c = row as Record<string, unknown>;
  for (const [field, ok] of checks(c)) {
    if (!ok) return `${table}[${index}].${field} is not something this app can store.`;
  }
  return null;
}

function reviewChecks(c: Record<string, unknown>): Check[] {
  return [
    ['page', isInt(c.page, 1, TOTAL_PAGES)],
    ['vision', c.vision === 'memory' || c.vision === 'seeing'],
    // Nullable since format 8: a page that recorded itself carries no verdict,
    // and `null` is how it says so. An older file's 3 is still a 3.
    ['rating', isBlank(c.rating) || isInt(c.rating, 1, 3)],
    ['date', typeof c.date === 'string' && DAY_RE.test(c.date)],
    ['id', isBlank(c.id) || isInt(c.id, 1, Number.MAX_SAFE_INTEGER)],
    ['categoryId', isBlank(c.categoryId) || isInt(c.categoryId, 1, Number.MAX_SAFE_INTEGER)],
    ['mistakes', isBlank(c.mistakes) || isInt(c.mistakes, 0, Number.MAX_SAFE_INTEGER)],
    ['seconds', isBlank(c.seconds) || isInt(c.seconds, 0, Number.MAX_SAFE_INTEGER)],
    // Since 2026-10-10, without a version: an older file has no such field, and
    // the column's default (read that day) is what every older row meant.
    ['earlier', isBlank(c.earlier) || typeof c.earlier === 'boolean' || c.earlier === 0 || c.earlier === 1],
    ['note', isBlank(c.note) || isText(c.note)],
    ['createdAt', isBlank(c.createdAt) || isText(c.createdAt)],
  ];
}

function categoryChecks(c: Record<string, unknown>): Check[] {
  const page = (v: unknown) => isBlank(v) || isInt(v, 1, TOTAL_PAGES);
  const surah = (v: unknown) => isBlank(v) || isInt(v, 1, 114);
  const ayah = (v: unknown) => isBlank(v) || isInt(v, 1, 286);
  return [
    ['id', isBlank(c.id) || isInt(c.id, 1, Number.MAX_SAFE_INTEGER)],
    // Not required to be non-empty: an old row where both names were blank is
    // odd but real, and losing the whole restore over it would be the wrong
    // trade. The cap is what actually matters here.
    ['name', isText(c.name)],
    ['color', isBlank(c.color) || (typeof c.color === 'string' && HEX_RE.test(c.color))],
    ['icon', isBlank(c.icon) || isText(c.icon)],
    ['vision', isBlank(c.vision) || c.vision === 'memory' || c.vision === 'seeing'],
    // **Not an integer.** A target can be named in lines, and a line is a
    // fifteenth of a page — "eight lines a day" is stored as 0.53. The column is
    // declared `integer` and holds a real anyway, because SQLite lets it; see
    // the half-page cases in `scripts/verify-schema.py`. Requiring a whole
    // number here would have refused the backup of anyone whose teacher set
    // their sabaq in lines, which is the ordinary case rather than the exotic
    // one.
    ['dailyGoal', isBlank(c.dailyGoal) || isFraction(c.dailyGoal, 0, TOTAL_PAGES)],
    ['dailyGoalFrom', isBlank(c.dailyGoalFrom) || (typeof c.dailyGoalFrom === 'string' && DAY_RE.test(c.dailyGoalFrom))],
    // A time that does not parse would schedule nothing, silently, for a
    // category whose editor still shows a reminder switched on. Several times,
    // comma-separated, since 2026-10-24; each one must parse.
    ['remindAt', isBlank(c.remindAt) || (typeof c.remindAt === 'string' && isReminderTimes(c.remindAt))],
    // The weekdays it is read on, "0,5"; absent in every file before 2026-10-24,
    // which is every day.
    ['days', isBlank(c.days) || (typeof c.days === 'string' && DAYS_RE.test(c.days))],
    ['round', isBlank(c.round) || isInt(c.round, 1, 100_000)],
    ['roundFrom', isBlank(c.roundFrom) || isInt(c.roundFrom, 0, Number.MAX_SAFE_INTEGER)],
    ['sortOrder', isBlank(c.sortOrder) || isInt(c.sortOrder, 0, 100_000)],
    ['countsTowardStrength', isBlank(c.countsTowardStrength) || isBool(c.countsTowardStrength)],
    ['rotation', isBlank(c.rotation) || isBool(c.rotation)],
    ['lastReadAt', isBlank(c.lastReadAt) || isText(c.lastReadAt)],
    ['createdAt', isBlank(c.createdAt) || isText(c.createdAt)],
    ['bookmarkPage', page(c.bookmarkPage)],
    ['bookmarkSurah', surah(c.bookmarkSurah)],
    ['bookmarkAyah', ayah(c.bookmarkAyah)],
    /*
     * `goalFrom`, `goalTo`, `trackFrom`/`trackTo` and their four ayah columns,
     * `resumePage` and `archived` used to be checked here — ten dead columns
     * that were still NOT NULL with defaults, so a string in one of them would
     * have sat in the table forever.
     *
     * Migration 0011 drops them, so there is nothing left for a bad value to sit
     * in and nothing to check. An old file that still carries them is not
     * refused for it: `upgradeTables` still *reads* `goalFrom` and `trackFrom`
     * on the way past — that is where a version 2 or 3 range lives — and
     * whatever remains on the row afterwards has no column to land in and is
     * dropped on insert.
     */
  ];
}

function rangeChecks(c: Record<string, unknown>): Check[] {
  return [
    ['categoryId', isInt(c.categoryId, 1, Number.MAX_SAFE_INTEGER)],
    ['fromPage', isInt(c.fromPage, 1, TOTAL_PAGES)],
    ['toPage', isInt(c.toPage, 1, TOTAL_PAGES)],
    ['fromSurah', isBlank(c.fromSurah) || isInt(c.fromSurah, 1, 114)],
    ['toSurah', isBlank(c.toSurah) || isInt(c.toSurah, 1, 114)],
    ['fromAyah', isBlank(c.fromAyah) || isInt(c.fromAyah, 1, 286)],
    ['toAyah', isBlank(c.toAyah) || isInt(c.toAyah, 1, 286)],
    ['sortOrder', isBlank(c.sortOrder) || isInt(c.sortOrder, 0, 100_000)],
  ];
}

/** A fraction of a page, as stored: never NaN, never below nothing. */
function isAmount(v: unknown, hi: number): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= hi;
}

function creditChecks(c: Record<string, unknown>): Check[] {
  return [
    ['categoryId', isInt(c.categoryId, 1, Number.MAX_SAFE_INTEGER)],
    ['page', isInt(c.page, 1, TOTAL_PAGES)],
    ['earned', isAmount(c.earned, 1)],
    ['day', isBlank(c.day) || (typeof c.day === 'string' && DAY_RE.test(c.day))],
    ['dayLines', isBlank(c.dayLines) || isAmount(c.dayLines, 1)],
  ];
}

function lineDayChecks(c: Record<string, unknown>): Check[] {
  return [
    ['categoryId', isInt(c.categoryId, 1, Number.MAX_SAFE_INTEGER)],
    ['date', typeof c.date === 'string' && DAY_RE.test(c.date)],
    ['lines', isAmount(c.lines, TOTAL_PAGES)],
  ];
}

function slipChecks(c: Record<string, unknown>): Check[] {
  return [
    ['id', isBlank(c.id) || isInt(c.id, 1, Number.MAX_SAFE_INTEGER)],
    ['categoryId', isBlank(c.categoryId) || isInt(c.categoryId, 1, Number.MAX_SAFE_INTEGER)],
    ['vision', c.vision === 'memory' || c.vision === 'seeing'],
    ['page', isInt(c.page, 1, TOTAL_PAGES)],
    ['line', isBlank(c.line) || isInt(c.line, 1, 15)],
    ['date', typeof c.date === 'string' && DAY_RE.test(c.date)],
    ['createdAt', isBlank(c.createdAt) || isText(c.createdAt)],
  ];
}

/** The hadith books' ids, repeated here so this file stays free of other imports. */
const HADITH_BOOKS = ['nawawi', 'bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik'];
/** More than any book holds (Bukhari's 7,589), and only a ceiling. */
const MAX_ORD = 100_000;

function hadithCategoryChecks(c: Record<string, unknown>): Check[] {
  return [
    ['id', isInt(c.id, 1, Number.MAX_SAFE_INTEGER)],
    ['name', typeof c.name === 'string' && c.name.length > 0 && c.name.length <= MAX_TEXT],
    ['sortOrder', isBlank(c.sortOrder) || isInt(c.sortOrder, 0, 100_000)],
    ['dailyGoal', isBlank(c.dailyGoal) || isInt(c.dailyGoal, 0, MAX_ORD)],
    ['dailyGoalFrom', isBlank(c.dailyGoalFrom) || (typeof c.dailyGoalFrom === 'string' && DAY_RE.test(c.dailyGoalFrom))],
    ['bookmarkBook', isBlank(c.bookmarkBook) || HADITH_BOOKS.includes(c.bookmarkBook as string)],
    ['bookmarkOrd', isBlank(c.bookmarkOrd) || isInt(c.bookmarkOrd, 1, MAX_ORD)],
    ['lastReadAt', isBlank(c.lastReadAt) || isText(c.lastReadAt)],
    ['createdAt', isBlank(c.createdAt) || isText(c.createdAt)],
  ];
}

function hadithSpanChecks(c: Record<string, unknown>): Check[] {
  return [
    ['id', isBlank(c.id) || isInt(c.id, 1, Number.MAX_SAFE_INTEGER)],
    ['categoryId', isInt(c.categoryId, 1, Number.MAX_SAFE_INTEGER)],
    ['book', HADITH_BOOKS.includes(c.book as string)],
    ['fromOrd', isInt(c.fromOrd, 1, MAX_ORD)],
    ['toOrd', isInt(c.toOrd, 1, MAX_ORD) && (c.toOrd as number) >= (c.fromOrd as number)],
    ['sortOrder', isBlank(c.sortOrder) || isInt(c.sortOrder, 0, 100_000)],
  ];
}

function hadithReadChecks(c: Record<string, unknown>): Check[] {
  return [
    ['id', isBlank(c.id) || isInt(c.id, 1, Number.MAX_SAFE_INTEGER)],
    ['categoryId', isInt(c.categoryId, 1, Number.MAX_SAFE_INTEGER)],
    ['book', HADITH_BOOKS.includes(c.book as string)],
    ['ord', isInt(c.ord, 1, MAX_ORD)],
    ['date', typeof c.date === 'string' && DAY_RE.test(c.date)],
    ['createdAt', isBlank(c.createdAt) || isText(c.createdAt)],
  ];
}

function pageStateChecks(c: Record<string, unknown>): Check[] {
  return [
    ['page', isInt(c.page, 1, TOTAL_PAGES)],
    ['vision', c.vision === 'memory' || c.vision === 'seeing'],
    ['lastDate', typeof c.lastDate === 'string' && DAY_RE.test(c.lastDate)],
    ['dueDate', typeof c.dueDate === 'string' && DAY_RE.test(c.dueDate)],
    ['rating', isInt(c.rating, 1, 3)],
    // The one float in the schema, and the one that must never be NaN: every
    // due date in the app is computed from it.
    ['halfLife', typeof c.halfLife === 'number' && Number.isFinite(c.halfLife) && c.halfLife > 0],
    ['reps', isBlank(c.reps) || isInt(c.reps, 0, 1_000_000)],
    ['lapses', isBlank(c.lapses) || isInt(c.lapses, 0, 1_000_000)],
  ];
}

function memorizedChecks(c: Record<string, unknown>): Check[] {
  return [
    ['page', isInt(c.page, 1, TOTAL_PAGES)],
    ['memorized', isBlank(c.memorized) || isBool(c.memorized)],
    ['memorizedDate', isBlank(c.memorizedDate) || (typeof c.memorizedDate === 'string' && DAY_RE.test(c.memorizedDate))],
  ];
}

function settingChecks(c: Record<string, unknown>): Check[] {
  return [
    ['key', typeof c.key === 'string' && c.key.length > 0 && c.key.length <= MAX_TEXT],
    ['value', isText(c.value)],
  ];
}

/**
 * Duplicated rather than imported from `reminderTime.ts`, to keep this module
 * free of other imports — the property its own header claims and the reason it
 * is unit-testable at all.
 */
function isReminderTime(value: string): boolean {
  const m = TIME_RE.exec(value);
  if (!m) return false;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

/** One time or several, comma-separated — at most a day's worth. */
function isReminderTimes(value: string): boolean {
  const parts = value.split(',');
  return parts.length <= 24 && parts.every(isReminderTime);
}

/**
 * The first thing wrong with any row, or null when every one of them is
 * storable. Stops at the first failure: this decides whether to restore at all,
 * and a file with one bad row is not restored whatever the other nine hundred
 * look like.
 */
export function validateTables(tables: BackupTables): string | null {
  const passes: [keyof BackupTables, (c: Record<string, unknown>) => Check[]][] = [
    ['categories', categoryChecks],
    ['categoryRanges', rangeChecks],
    ['reviews', reviewChecks],
    ['pageState', pageStateChecks],
    ['memorized', memorizedChecks],
    ['settings', settingChecks],
    ['pageCredit', creditChecks],
    ['lineDays', lineDayChecks],
    ['slips', slipChecks],
    ['hadithCategories', hadithCategoryChecks],
    ['hadithSpans', hadithSpanChecks],
    ['hadithReads', hadithReadChecks],
  ];
  for (const [name, checks] of passes) {
    const rows = tables[name];
    for (let i = 0; i < rows.length; i++) {
      const bad = firstFailure(rows[i], name, i, checks);
      if (bad) return bad;
    }
  }
  return null;
}

/**
 * Settings that describe *this phone*, not the user's reading — never written
 * into a backup, and never taken from one.
 *
 * `langpacks` lists the languages downloaded here, and the files themselves are
 * not in the backup: restoring another phone's list would claim packs that are
 * not on disk, and restoring an older list hid packs that are. It is also JSON
 * that grows with every language, and past `MAX_TEXT` it used to make the whole
 * file refuse to restore — found in the 2026-10-16 sweep: six Qur'an and four
 * hadith packs come to about 1,080 characters.
 */
// `backup_folder_*`: a folder this phone gave the app permission to write to.
// Another phone has no such permission, so the choice never travels.
export const DEVICE_ONLY_SETTINGS: readonly string[] = [
  'langpacks',
  'intro_full_day',
  'backup_folder_uri',
  'backup_folder_name',
  'backup_folder_last',
  // Which update this phone's own safety copy was made before (`src/db/snapshot.ts`).
  // Carried to another phone, it would say a copy exists that does not.
  'snapshot_before_migration',
];

function settingKey(row: unknown): string | undefined {
  if (typeof row !== 'object' || row === null) return undefined;
  const key = (row as Record<string, unknown>).key;
  return typeof key === 'string' ? key : undefined;
}

/** The settings rows worth carrying to another phone. */
export function portableSettings<T>(rows: readonly T[]): T[] {
  return rows.filter((r) => !DEVICE_ONLY_SETTINGS.includes(settingKey(r) ?? ''));
}

/**
 * Settings rows that cannot be stored, and the device-only ones, taken out of
 * a file before it is checked.
 *
 * **A bad setting no longer sinks the whole restore.** Every other table stays
 * strict — a malformed review is a damaged log and the file is refused — but a
 * setting is a preference: losing one over-long row is a small, named loss,
 * and refusing months of reading over it is not.
 */
export function dropUnstorableSettings(tables: BackupTables): { tables: BackupTables; dropped: string[] } {
  const dropped: string[] = [];
  const settings = tables.settings.filter((row, i) => {
    const key = settingKey(row);
    if (key !== undefined && DEVICE_ONLY_SETTINGS.includes(key)) return false;
    if (firstFailure(row, 'settings', i, settingChecks) === null) return true;
    dropped.push(key ?? `#${i}`);
    return false;
  });
  return { tables: { ...tables, settings }, dropped };
}

export type PreparedBackup =
  | {
      ok: true;
      backup: Backup;
      counts: Record<keyof BackupTables, number>;
      tables: BackupTables;
      /** Settings left out because they could not be stored. Named so the screen can say so. */
      dropped: string[];
    }
  | { ok: false; error: string };

/**
 * Everything that must happen to a file before it is allowed to replace a
 * database: parse it, bring it up to the current shape, then check every row.
 *
 * **The order is the point, and so is having one place that knows it.** The
 * screen used to parse, and the import used to parse and upgrade, and neither
 * validated. Anything checking rows before the upgrade rejects good old files;
 * anything checking them inside `importBackup` alone checks them after the
 * delete has already been issued. So both callers come through here, and the
 * screen's confirmation dialog never appears for a file that cannot be stored.
 */
export function prepareBackup(text: string, today?: string): PreparedBackup {
  const parsed = parseBackup(text);
  if (!parsed.ok) return parsed;

  const { tables, dropped } = dropUnstorableSettings(upgradeTables(parsed.backup.tables, parsed.backup.version, today));

  const bad = validateTables(tables);
  if (bad) return { ok: false, error: bad };

  return { ok: true, backup: parsed.backup, counts: parsed.counts, tables, dropped };
}

/** A row's numeric field, or undefined for anything that isn't one. */
function numberField(row: unknown, key: string): number | undefined {
  if (typeof row !== 'object' || row === null) return undefined;
  const value = (row as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : undefined;
}

/** Every category id the file actually holds. */
function categoryIds(tables: BackupTables): Set<number> {
  const ids = new Set<number>();
  for (const row of tables.categories) {
    const id = numberField(row, 'id');
    if (id !== undefined) ids.add(id);
  }
  return ids;
}

/**
 * What is wrong with an otherwise valid file, in words, before it replaces
 * everything.
 *
 * A backup is a straight dump of the tables, so it is only ever as sound as the
 * database it came from — and the app has had two ways of damaging that
 * database, both now fixed (`src/db/seed.ts`, and the restore itself, which used
 * to run outside the transaction it claimed to be in). The signature both leave
 * is the same: reviews still carrying the id of a category that is gone. Foreign
 * keys are off, so nothing swept them up; they simply stop appearing anywhere
 * that groups by category.
 *
 * Saying so is the difference between "the app is giving me wrong data" and "the
 * file I am restoring from is the damaged one" — which decides whether the fix
 * is to restore an older backup or to stop restoring this one.
 */
export function backupWarnings(tables: BackupTables): string[] {
  const known = categoryIds(tables);
  const warnings: string[] = [];

  let orphaned = 0;
  const lost = new Set<number>();
  for (const row of tables.reviews) {
    const id = numberField(row, 'categoryId');
    if (id !== undefined && !known.has(id)) {
      orphaned++;
      lost.add(id);
    }
  }
  if (orphaned) {
    warnings.push(
      `${orphaned} of ${tables.reviews.length} reviews name ${lost.size} ${
        lost.size === 1 ? 'category' : 'categories'
      } this file does not contain. They will restore, and the pages stay on the wall, but nothing will show them under a category.`,
    );
  }

  return warnings;
}

/** Summary line for the confirmation dialog, so the user sees what they're replacing. */
export function describeBackup(counts: Record<keyof BackupTables, number>): string {
  return `${counts.reviews} reviews, ${counts.categories} categories, ${counts.categoryRanges} ranges`;
}

/**
 * The app's own extension, his ask of 2026-10-27: "backup-date.taahud". The
 * content is the same JSON as ever — only the name changed — so a `.json` file
 * from before still restores (the picker takes any file and reads its text).
 */
export const BACKUP_EXT = '.taahud';

/**
 * The type the file is handed to Android as. Not `application/json`: a
 * Storage Access Framework folder appends the extension it knows for the type
 * when the name does not end in it, which would make "….taahud.json".
 * `octet-stream` has no extension of its own, so the name is kept as given.
 */
export const BACKUP_MIME = 'application/octet-stream';

export function backupFileName(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `backup-${y}-${m}-${d}${BACKUP_EXT}`;
}
