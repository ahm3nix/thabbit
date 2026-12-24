import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Whether a page was recited from memory or read with sight. */
export type Vision = 'memory' | 'seeing';

/** Both lenses, for code that has to rebuild or sweep every schedule. */
export const VISIONS: readonly Vision[] = ['memory', 'seeing'];

/**
 * Revision categories — the spine of the app.
 *
 * Every category sits under one of the two things the user actually
 * distinguishes: **Seeing** or **Memory**. Those two are fixed and are not rows;
 * everything below them is the user's own ("Sabaq", "Muraja'ah", whatever they
 * revise). Seeing and Memory keep *separate* lists, so a "Sabaq" under each is
 * two independent categories with their own bookmark and their own tracked
 * range — the user's explicit choice, because the two are different work.
 *
 * Nothing is seeded. The user makes their own; see `seed.ts`.
 */
export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /**
   * One name, in whichever script the user thinks in.
   *
   * There was a second `name_ar` column beside this, and the editor asked for
   * both. Nobody has two names for their own revision — they have one, and it is
   * either "Sabaq" or "سبق". Migration 0006 drops the column, and everything
   * that draws a name asks `isArabicText` how to set it (see `src/lib/script.ts`
   * and `nameStyle` in the kit) instead of being told by a second field.
   */
  name: text('name').notNull(),
  color: text('color').notNull(),
  icon: text('icon').notNull(),
  /** Which of the two main categories this one lives under. */
  vision: text('vision').notNull().$type<Vision>().default('memory'),
  /**
   * The bookmark — the last ayah the user logged, and the page it sits on.
   *
   * This is the whole of tracking: you type where you stopped, the card shows
   * it, and Read reopens there. Null until the first log. `bookmarkPage` is
   * derived from the other two via `pageOfAyah`, stored so progress arithmetic
   * and the tracking grid don't have to resolve it on every render.
   */
  bookmarkSurah: integer('bookmark_surah'),
  bookmarkAyah: integer('bookmark_ayah'),
  bookmarkPage: integer('bookmark_page'),
  /**
   * When the bookmark last moved, as a local ISO timestamp. Today's card reads
   * "page 11 · Al-Baqarah 141 · 2:40 PM" off this.
   *
   * Separate from `reviews.createdAt` (UTC, and there is one per page) because
   * the question here is "when did I last read", which is one answer per
   * category, in the user's own clock. Null on rows that predate auto-sync.
   */
  lastReadAt: text('last_read_at'),
  /**
   * Pages a day the user means to keep to; 0 means they have named none.
   *
   * Not a deadline and not a promise — tracking forecasts the finish date from
   * what has actually been read. This is the other question people ask ("if I
   * hold two a day, when am I done?"), and the tracking screen answers it beside
   * the measured one so the two can be compared.
   */
  dailyGoal: integer('daily_goal').notNull().default(0),
  /**
   * The day `dailyGoal` was last chosen, as `YYYY-MM-DD`. Null when there is no
   * target.
   *
   * Without this the target is a number with no history, and the only thing it
   * can answer is "when would that finish". With it the app can also say
   * **whether you have kept to it**: pages owed since this day, against pages
   * actually covered since this day, is how far behind or ahead you are.
   *
   * It is reset every time the number changes, deliberately. A debt run up
   * against three a day is not a debt you owe once you have decided on one a
   * day — carrying it over would punish the user for lowering a target to one
   * they can keep, which is the one thing this figure must never do.
   */
  dailyGoalFrom: text('daily_goal_from'),
  /**
   * Which time through the range this is. 1 until the user finishes it once.
   *
   * A range is not a thing you do and are done with — muraja'ah is the same
   * pages again, and again. Finishing used to leave a card reading "Finished"
   * with nowhere to go, so the screen now offers the next round and this counts
   * them.
   */
  round: integer('round').notNull().default(1),
  /**
   * The review id the current round started after. Everything with a larger id
   * belongs to this round; everything at or below it is a previous time through.
   *
   * An id rather than a date, deliberately. Rounds turn over mid-day — you
   * finish the range in the morning and start again after 'asr — and a
   * `date >= roundStart` filter would count the morning's pages towards the
   * afternoon's round. Ids only go up, so the split is exact and needs no clock.
   *
   * **Nothing is deleted when a round turns.** `reviews` keeps every page, so
   * the history screen, the streaks and the heatmap are untouched; only the
   * progress bar, the wall and the forecast look at one round at a time.
   */
  roundFrom: integer('round_from').notNull().default(0),
  /**
   * A daily reminder for this category, as `HH:MM`, or null for none.
   *
   * Per category rather than one for the app, because that is the shape of the
   * question people actually have: sabaq is a morning thing and muraja'ah an
   * evening one, and a single alarm saying "revise" cannot mean both. The
   * app-wide reminder in Settings is still there and still independent.
   *
   * **Several times, comma-separated, since 2026-10-24** — `"07:00,13:30"`.
   * Asked for with the weekday categories: al-Kahf on a Friday wants reminding
   * more than once that day. A single time is the same string it always was,
   * so nothing had to be migrated. Read through `parseReminderTimes`.
   */
  remindAt: text('remind_at'),
  /**
   * The weekdays this category is read on, as `Date.getDay()` counts them
   * (0 = Sunday … 5 = Friday), comma-separated: `"5"` is Fridays only. Null is
   * every day, which is every category made before 2026-10-24.
   *
   * Asked for as *"I can make a category for Jumu'ah, surah al-Kahf, it will
   * track on Friday and give multiple notifications"*. On its other days it
   * owes nothing, rings nothing and is never behind; on each of its days it
   * starts again from the first page (`startDueRounds`). Read through
   * `parseDays` in `src/lib/weekdays.ts`.
   */
  days: text('days'),
  /**
   * Whether logging here repaints the Mushaf Wall. Reciting from memory should
   * strengthen a page; reading it with sight arguably shouldn't. User's call.
   */
  countsTowardStrength: integer('counts_toward_strength', { mode: 'boolean' })
    .notNull()
    .default(true),
  /**
   * Opt-in 30-day juz rotation (the prototype's manzil behaviour), available to
   * any category rather than hardcoded to one named "Manzil".
   */
  rotation: integer('rotation', { mode: 'boolean' }).notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

/**
 * The stretches of mushaf a category works through. **As many as it needs.**
 *
 * This was two columns on `categories` until the user said what his muraja'ah
 * actually looks like: *"in one category I can add multiple ranges — Baqarah to
 * Baqarah, then Surah An-Naml to Surah Al-'Ankabut, then An-Naba' to An-Nas."*
 * Those are three separate pieces of the mushaf with hundreds of pages between
 * them, and a single from/to could only say "page 2 to page 604" — which is not
 * what he is revising, and would have put six hundred pages in the denominator
 * of every forecast.
 *
 * **A category with no rows here covers the whole mushaf.** That is what a
 * category which has not committed to a range means, and it is why the rows are
 * simply absent rather than one row spanning 1–604: the two would print
 * differently and only one of them is what the user said.
 *
 * **Pages are the truth**, because a review is page-shaped and so is the wall.
 * Whatever a range was named in — surahs, a juz, two ayat — resolves to a page
 * pair before it is stored. The four ayah columns keep the ends the user
 * actually typed, and are display only: surah and juz ranges are recognised
 * back out of the pages themselves (`surahRangeOfPages`, `juzRangeOfPages`), so
 * they store nothing here, but an ayah range cannot be, because "from 2:141"
 * and "from 2:135" are the same page and the app must say back the one that was
 * typed.
 *
 * **Ranges may overlap, and nothing stops them.** Two that cross are not an
 * error — the second may be a smaller piece the user wants named separately —
 * so every count over them goes through the union of their pages rather than
 * the sum of their sizes. See `unionPages` in `src/lib/range.ts`.
 */
export const categoryRanges = sqliteTable(
  'category_ranges',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /**
     * The cascade is declared and does **not** fire: the app never turns
     * `PRAGMA foreign_keys` on. `removeCategory` deletes these rows itself, and
     * the clause is here to say what the relationship is.
     */
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    fromPage: integer('from_page').notNull(),
    toPage: integer('to_page').notNull(),
    fromSurah: integer('from_surah'),
    fromAyah: integer('from_ayah'),
    toSurah: integer('to_surah'),
    toAyah: integer('to_ayah'),
    /** The order they were added in, which is the order they are read back in. */
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('category_ranges_category_idx').on(t.categoryId)],
);

/**
 * The review log. The prototype overwrote `pages[p]` on every review and
 * destroyed its own history, which made stats and pace impossible; here
 * every reading is its own row and per-page state is derived in `page_state`.
 *
 * Append-only in normal use — nothing that *records* reading ever revisits a
 * row. The exceptions are the correction paths in `src/db/reviews.ts`, added
 * once reading became automatic: a page that logs itself after fifteen seconds
 * will sometimes log the wrong one, and a record that cannot be corrected is one
 * the user stops trusting. Those paths rebuild `page_state` for every page they
 * touch, because its half-life depends on the order reviews arrived in.
 */
export const reviews = sqliteTable(
  'reviews',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    page: integer('page').notNull(),
    /** Kept on delete so a hard-deleted category can't take history with it. */
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    vision: text('vision').notNull().$type<Vision>(),
    /**
     * How it went: 1 = weak, 2 = okay, 3 = strong — or **null when nobody said**.
     *
     * Nullable since migration 0011, and the null is the point. Reading records
     * itself and does not ask how it went, so for most of the log there is no
     * verdict and there never was one; the column held `3` for those rows
     * because it had to hold something. That made the two indistinguishable —
     * the history screen could not show a rating without claiming a judgement
     * nobody made, and nothing could offer to rate a page that had not been
     * rated, because every page looked rated.
     *
     * Existing `3`s are left exactly as they are by the migration. They are not
     * wrong, they are merely unverifiable, and rewriting somebody's log to say
     * "actually, nobody knows" is a worse answer than leaving it. What changes
     * is that everything written from here on is honest.
     *
     * `src/lib/srs.ts` reads a null as 3, which is what the schedule has always
     * been computed from. See `ratingOrDefault`.
     */
    rating: integer('rating'),
    mistakes: integer('mistakes').notNull().default(0),
    seconds: integer('seconds'),
    /** Local calendar day, YYYY-MM-DD — what streaks and the pace count on. */
    date: text('date').notNull(),
    /**
     * Read before it was written down — pages typed in by hand for reading done
     * on some earlier day nobody recorded.
     *
     * Such a page is progress through the range, so it fills the bar and the
     * wall like any other. It is **not** today's reading: it must not set the
     * pace, pay a daily target, settle today's reminder or light a streak day.
     * Without this, logging 148 pages read over past weeks made the plan card say
     * "Read today: 148 pages · you're 108 pages ahead" to someone who reads forty
     * a day (reported on device, 2026-10-10). `date` still holds the day it was
     * written down, which is what the schedule and the history go by.
     */
    earlier: integer('earlier', { mode: 'boolean' }).notNull().default(false),
    note: text('note'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [
    index('reviews_date_idx').on(t.date),
    index('reviews_page_vision_idx').on(t.page, t.vision),
    index('reviews_category_idx').on(t.categoryId),
  ],
);

/**
 * Derived cache of each page's current strength, keyed by page *and* vision so
 * the same page can be strong when read with sight and weak from memory — that
 * gap is the whole point of the vision toggle.
 *
 * Only reviews in a category with `countsTowardStrength` reach this table.
 */
export const pageState = sqliteTable(
  'page_state',
  {
    page: integer('page').notNull(),
    vision: text('vision').notNull().$type<Vision>(),
    lastDate: text('last_date').notNull(),
    rating: integer('rating').notNull(),
    /** Adaptive: grows as the page is nailed, collapses when it's fumbled. */
    halfLife: real('half_life').notNull(),
    reps: integer('reps').notNull().default(0),
    lapses: integer('lapses').notNull().default(0),
    dueDate: text('due_date').notNull(),
  },
  (t) => [primaryKey({ columns: [t.page, t.vision] }), index('page_state_due_idx').on(t.dueDate)],
);

/*
 * There was a `goals` table here — a stretch of mushaf, a deadline, and a reset.
 * It is gone, and migration 0005 drops it.
 *
 * It and a category's tracking range were the same object described twice: both
 * a span of pages, both advanced by the same reviews, both drawn as the same
 * bar. What a goal had that tracking lacked was arithmetic about time, and that
 * did not need a second table — a tracked range plus the dates its pages were
 * read on forecasts a finish date on its own, without asking the user to commit
 * to one first. See `src/lib/pace.ts`.
 */

/**
 * A page part-read, for someone whose daily target is **less than a page**.
 *
 * The reader records a page once it has been on screen long enough, and for
 * almost everyone that is right: you opened the page, you read it. It is wrong
 * for the person who set a target of three lines a day. They sit with one page
 * for a week — and the app was logging the whole of it on the first evening,
 * marking read what they had not read yet and moving their place past it.
 * Reported on device: *"i have selected 0.2 ... but still its logging page
 * complete"*.
 *
 * So while the target is under a page, **a day's sitting earns a day's share**
 * of the page rather than the page. One row per page in progress: `earned` is
 * how much of it has been earned so far, in pages, and `day` is the last
 * calendar day it earned anything — the guard that stops a second sitting on
 * the same evening buying a second share. When `earned` reaches a whole page
 * the row is deleted and the page is logged like any other, which is the moment
 * the bookmark moves on.
 *
 * **Nothing here is a review.** No count, no streak, no forecast and no square
 * on the wall reads this table: a page part-read is not a page read, and the
 * one thing that must stay true is that finishing the page is what records it.
 * The single exception is today's reminder, which stands down for a share
 * earned — see `reminderSources`. Today's target has been kept, whatever the
 * page still owes.
 *
 * Rows belong to the round they were earned in, so `startNextRound` and
 * `clearLoggedData` sweep them away with everything else.
 */
export const pageCredit = sqliteTable(
  'page_credit',
  {
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    page: integer('page').notNull(),
    /** How much of the page has been earned, in pages: 0 to just under 1. */
    earned: real('earned').notNull().default(0),
    /** The last local day this page earned a share, as `YYYY-MM-DD`. */
    day: text('day'),
    /**
     * Of `earned`, what was added on `day`, in pages.
     *
     * `earned` is where the page stands; this is what today's sitting put there,
     * which is the only figure Tracking can honestly call "read today". Without
     * it the card had to assume the day earned exactly its target.
     */
    dayLines: real('day_lines').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.categoryId, t.page] })],
);

/**
 * Lines read per category per day, towards pages not logged whole.
 *
 * `page_credit` says where a part-read page stands and keeps only the last day
 * it was worked, so it cannot say *which days* were read — and a day of lines
 * is a day of reading. Without this the streak broke on every day that was
 * lines only: reported on device, 2026-09-30, "day streak 0" beside a card
 * showing fourteen lines read. The streaks and the heatmap read it alongside
 * `reviews`.
 *
 * In pages, like every amount here. When a page is logged whole the lines it
 * earned *that day* come back off, because the day now has the page itself —
 * see `settleCredits`. History, so the backup carries it.
 */
export const lineDays = sqliteTable(
  'line_days',
  {
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    lines: real('lines').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.categoryId, t.date] })],
);

/**
 * Every slip, one row each, with the line it was on when that is known.
 *
 * Slips used to be a count on the review (`reviews.mistakes`), which could say
 * neither *where* on the page nor be taken back once the reader's pill had
 * gone. Asked for on 2026-10-09: "if I hifz it right, how can I undo it", and
 * "when I am revealing by line it stores with line number too". So a slip is
 * its own row — written the moment it is marked, whether or not the page has
 * been logged yet — and removing one is deleting it.
 *
 * `line` is 1-15 when the slip was marked with the page covered (the line just
 * uncovered), null when it was marked on an open page. Migration 0015 moved
 * every old count here with a null line and zeroed `reviews.mistakes`.
 *
 * Kept when a category is deleted, as reviews are: the list is per vision.
 */
export const slips = sqliteTable(
  'slips',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    vision: text('vision').notNull().$type<Vision>(),
    page: integer('page').notNull(),
    line: integer('line'),
    /**
     * The word, as `surah:ayah:word` (the word's place in its ayah, from 1),
     * when the slip was marked on a word rather than a line — the public
     * build's drawn mushaf knows where every word is; the scans do not, so the
     * personal build never sets it. Keyed by ayah rather than by page so it
     * survives a change of mushaf, and so a partner's tasmee' or a listening
     * check can later write the same thing. Migration 0019.
     */
    word: text('word'),
    date: text('date').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [index('slips_vision_page_idx').on(t.vision, t.page)],
);

/**
 * Hadith tracking — asked for on 2026-10-21: "hadith should be tracked like the
 * Qur'an". A category covers books or spans of their chapters, and has a daily
 * target and nothing else: no rounds, reminders or forecasts (his answer).
 *
 * The bookmark is a place in the book (`bookmark_book`, `bookmark_ord`), moved
 * forwards only. `daily_goal` is hadith a day, 0 for none; `daily_goal_from`
 * the day it was chosen, as `categories.daily_goal_from` is, so the app can
 * say how many behind you are.
 *
 * `PRAGMA foreign_keys` is off in this app, so `removeHadithCategory` deletes
 * the spans and reads itself; the `references` clauses are documentation.
 */
export const hadithCategories = sqliteTable('hadith_categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  dailyGoal: integer('daily_goal').notNull().default(0),
  dailyGoalFrom: text('daily_goal_from'),
  bookmarkBook: text('bookmark_book'),
  bookmarkOrd: integer('bookmark_ord'),
  lastReadAt: text('last_read_at'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

/**
 * One stretch of a book a hadith category covers: positions `from_ord` to
 * `to_ord` of `book` (its order in the book, not the printed number, which has
 * gaps and "402.2"s). A whole book is its first to its last.
 */
export const hadithSpans = sqliteTable(
  'hadith_spans',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    categoryId: integer('category_id')
      .notNull()
      .references(() => hadithCategories.id, { onDelete: 'cascade' }),
    book: text('book').notNull(),
    fromOrd: integer('from_ord').notNull(),
    toOrd: integer('to_ord').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('hadith_spans_category_idx').on(t.categoryId)],
);

/**
 * A hadith read, once per category — there are no rounds, so reading it again
 * changes nothing. `date` is the day it was first read, which is what the
 * daily target counts.
 */
export const hadithReads = sqliteTable(
  'hadith_reads',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    categoryId: integer('category_id')
      .notNull()
      .references(() => hadithCategories.id, { onDelete: 'cascade' }),
    book: text('book').notNull(),
    ord: integer('ord').notNull(),
    date: text('date').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [uniqueIndex('hadith_reads_unique_idx').on(t.categoryId, t.book, t.ord, t.date)],
);

/**
 * What the user already knows. Finish-by and khatm pace are meaningless without
 * it, which is why onboarding captures it up front.
 */
export const memorized = sqliteTable('memorized', {
  page: integer('page').primaryKey(),
  memorized: integer('memorized', { mode: 'boolean' }).notNull().default(true),
  memorizedDate: text('memorized_date'),
});

/** Loose key/value bag: rotation anchor, reminder time, theme, dev date override. */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export type HadithCategory = typeof hadithCategories.$inferSelect;
export type HadithSpan = typeof hadithSpans.$inferSelect;
export type HadithRead = typeof hadithReads.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type CategoryRange = typeof categoryRanges.$inferSelect;
export type NewCategoryRange = typeof categoryRanges.$inferInsert;
export type Review = typeof reviews.$inferSelect;
export type NewReview = typeof reviews.$inferInsert;
export type PageState = typeof pageState.$inferSelect;
export type PageCredit = typeof pageCredit.$inferSelect;
export type LineDay = typeof lineDays.$inferSelect;
export type Slip = typeof slips.$inferSelect;
