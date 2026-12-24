#!/usr/bin/env python3
"""Executes the generated Drizzle migration against a real SQLite engine and
asserts the behaviours the app relies on.

    npm run db:verify

expo-sqlite has no Node build and jest-expo mocks it, so the SQL itself can't be
exercised from the jest suite. This covers that gap using Python's bundled
SQLite. The TypeScript side only has to get the queries right; the guarantees
below are properties of the schema.
"""
import datetime
import glob
import sqlite3
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
migrations = sorted(glob.glob(str(REPO / "drizzle" / "*.sql")))
if not migrations:
    sys.exit("no migrations found — run `npm run db:generate` first")

def apply(con, paths):
    """Runs migrations the way drizzle's expo migrator does: split on the
    breakpoint marker, execute each chunk in order."""
    for path in paths:
        for stmt in Path(path).read_text().split("--> statement-breakpoint"):
            if stmt.strip():
                con.executescript(stmt.strip())


def migrations_before(tag):
    """Every migration older than the one named — the database as it stood the
    moment before it ran. (Not "all but that one": a later migration may alter
    a table that one creates.)"""
    return [m for m in migrations if Path(m).name < tag]


def fresh(paths=migrations):
    con = sqlite3.connect(":memory:")
    con.execute("PRAGMA foreign_keys = ON")
    apply(con, paths)
    return con


con = fresh()

fails = []


def check(label, got, want):
    ok = got == want
    print(f"{'ok  ' if ok else 'FAIL'} {label}: {got!r}" + ("" if ok else f" (want {want!r})"))
    if not ok:
        fails.append(label)


def add_category(name, **kw):
    cols = {"name": name, "color": "#2E7D5B", "icon": "book-outline"}
    cols.update(kw)
    keys = ", ".join(cols)
    marks = ", ".join("?" * len(cols))
    cur = con.execute(f"INSERT INTO categories ({keys}) VALUES ({marks})", tuple(cols.values()))
    return cur.lastrowid


def add_review(page, category_id, vision="memory", rating=3, date="2026-07-30"):
    con.execute(
        "INSERT INTO reviews (page, category_id, vision, rating, date) VALUES (?,?,?,?,?)",
        (page, category_id, vision, rating, date),
    )


print("— structure —")
tables = sorted(r[0] for r in con.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"))
check("tables", tables, ["categories", "category_ranges", "hadith_categories", "hadith_reads", "hadith_spans",
                         "line_days", "memorized", "page_credit", "page_state", "reviews", "settings", "slips"])

idx = sorted(r[0] for r in con.execute(
    "SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'"))
check("indexes", idx, ["category_ranges_category_idx", "hadith_reads_unique_idx", "hadith_spans_category_idx",
                       "page_state_due_idx",
                       "reviews_category_idx", "reviews_date_idx", "reviews_page_vision_idx",
                       "slips_vision_page_idx"])

print("\n— categories the user makes (nothing is seeded any more) —")
# Seeing and Memory keep separate lists, so the same name under each is two
# independent rows with their own bookmark and their own tracked range.
seeing_sabaq = add_category("Sabaq", vision="seeing")
memory_sabaq = add_category("Sabaq", vision="memory")
memory_dour = add_category("Muraja'ah", vision="memory")
check("same name under both visions is two rows",
      con.execute("SELECT count(*) FROM categories WHERE name='Sabaq'").fetchone()[0], 2)
check("they are told apart by vision",
      sorted(r[0] for r in con.execute("SELECT vision FROM categories WHERE name='Sabaq'")),
      ["memory", "seeing"])
check("vision defaults to memory",
      con.execute("SELECT vision FROM categories WHERE id=?",
                  (add_category("No vision given"),)).fetchone()[0], "memory")
check("a fresh category has no bookmark",
      con.execute("SELECT bookmark_surah, bookmark_ayah, bookmark_page FROM categories"
                  " WHERE name='No vision given'").fetchone(), (None, None, None))
check("created_at auto-filled",
      con.execute("SELECT count(*) FROM categories WHERE created_at IS NOT NULL").fetchone()[0], 4)
# 0018: the weekdays a category is read on. Null is every day — every row
# made before the column existed — and a Friday-only one round-trips.
check("days defaults to every day (null)",
      con.execute("SELECT count(*) FROM categories WHERE days IS NULL").fetchone()[0], 4)
kahf = add_category("Al-Kahf", days="5", remind_at="07:00,13:30,17:00")
check("days and several reminder times round-trip",
      con.execute("SELECT days, remind_at FROM categories WHERE id=?", (kahf,)).fetchone(),
      ("5", "07:00,13:30,17:00"))
con.execute("DELETE FROM categories WHERE id=?", (kahf,))

print("\n— the bookmark is the whole of tracking —")
con.execute("UPDATE categories SET bookmark_surah=2, bookmark_ayah=142, bookmark_page=22"
            " WHERE id=?", (memory_sabaq,))
check("bookmark round-trips",
      con.execute("SELECT bookmark_surah, bookmark_ayah, bookmark_page FROM categories WHERE id=?",
                  (memory_sabaq,)).fetchone(), (2, 142, 22))
# Moving one category's bookmark must never touch another's, including the
# same-named one on the other side.
check("the other vision's Sabaq is untouched",
      con.execute("SELECT bookmark_page FROM categories WHERE id=?",
                  (seeing_sabaq,)).fetchone()[0], None)

# A bookmark move records the pages it covered, which is what the tracking grid
# and the streak count. Distinct pages, so re-reading never inflates progress.
for page in (20, 21, 22, 22):
    add_review(page, memory_sabaq, date="2026-08-02")
check("re-read pages collapse to distinct pages in range",
      con.execute("SELECT count(DISTINCT page) FROM reviews WHERE category_id=?"
                  " AND page BETWEEN 1 AND 604", (memory_sabaq,)).fetchone()[0], 3)
add_review(600, memory_dour, date="2026-08-02")
check("a tracked range excludes work done outside it",
      con.execute("SELECT count(DISTINCT page) FROM reviews WHERE category_id=?"
                  " AND page BETWEEN 582 AND 604", (memory_sabaq,)).fetchone()[0], 0)
check("and counts work done inside it",
      con.execute("SELECT count(DISTINCT page) FROM reviews WHERE category_id=?"
                  " AND page BETWEEN 582 AND 604", (memory_dour,)).fetchone()[0], 1)
con.execute("DELETE FROM reviews WHERE category_id IN (?,?)", (memory_sabaq, memory_dour))

print("\n— page state is keyed by page AND vision —")
con.execute("INSERT INTO page_state VALUES (442,'memory','2026-07-30',3,10.0,1,0,'2026-08-09')")
con.execute("INSERT INTO page_state VALUES (442,'seeing','2026-07-30',2,5.0,1,0,'2026-08-04')")
check("same page holds two independent rows",
      con.execute("SELECT count(*) FROM page_state WHERE page=442").fetchone()[0], 2)
check("their strengths differ",
      [r[0] for r in con.execute(
          "SELECT half_life FROM page_state WHERE page=442 ORDER BY vision")], [10.0, 5.0])
try:
    con.execute("INSERT INTO page_state VALUES (442,'memory','2026-07-31',3,10.0,1,0,'2026-08-10')")
    check("duplicate (page,vision) rejected", "accepted", "rejected")
except sqlite3.IntegrityError:
    check("duplicate (page,vision) rejected", "rejected", "rejected")

print("\n— deleting a category never destroys the reading —")
# Archiving is gone; deleting is the only outcome. The app unhooks the reviews
# itself before the delete (`removeCategory`), because it never turns
# `PRAGMA foreign_keys` on and the ON DELETE clause therefore does nothing at
# runtime. Simulated here in the same order.
doomed_id = add_category("Typo")
add_review(200, doomed_id)
con.execute("UPDATE reviews SET category_id=NULL WHERE category_id=?", (doomed_id,))
con.execute("DELETE FROM categories WHERE id=?", (doomed_id,))
check("reviews survive a category delete",
      con.execute("SELECT count(*) FROM reviews WHERE page=200").fetchone()[0], 1)
check("the surviving review has no category",
      con.execute("SELECT category_id FROM reviews WHERE page=200").fetchone()[0], None)

# And the other choice the dialog offers: take the reading with the category.
purged_id = add_category("Mistake")
add_review(201, purged_id)
con.execute("DELETE FROM reviews WHERE category_id=?", (purged_id,))
con.execute("DELETE FROM categories WHERE id=?", (purged_id,))
check("deleting everything leaves nothing behind",
      con.execute("SELECT count(*) FROM reviews WHERE page=201").fetchone()[0], 0)

print("\n— a category holds as many ranges as it needs —")
multi = add_category("Muraja'ah, three pieces")
for i, (a, b) in enumerate([(2, 49), (377, 404), (582, 604)]):
    con.execute("INSERT INTO category_ranges (category_id, from_page, to_page, sort_order)"
                " VALUES (?,?,?,?)", (multi, a, b, i))
check("all three are stored",
      con.execute("SELECT count(*) FROM category_ranges WHERE category_id=?",
                  (multi,)).fetchone()[0], 3)
check("and come back in the order they were added",
      [r[0] for r in con.execute("SELECT from_page FROM category_ranges WHERE category_id=?"
                                 " ORDER BY sort_order", (multi,))], [2, 377, 582])
# The union is what every count goes through — never the sum of the sizes, which
# would double-count anything overlapping.
con.execute("INSERT INTO category_ranges (category_id, from_page, to_page, sort_order)"
            " VALUES (?,?,?,?)", (multi, 590, 604, 3))
check("an overlapping range is allowed rather than rejected",
      con.execute("SELECT count(*) FROM category_ranges WHERE category_id=?",
                  (multi,)).fetchone()[0], 4)
check("a category with no rows here has no range, which means the whole mushaf",
      con.execute("SELECT count(*) FROM category_ranges WHERE category_id=?",
                  (memory_sabaq,)).fetchone()[0], 0)

print("\n— tracking counts distinct pages, and dates each by its first reading —")
# This is `trackedPagesQuery`, which the whole tracking screen is built on: one
# row per page of the range, carrying the day that page stopped being work to do.
# The count of rows is the progress; the dates on them are the pace.
seeing_cat = add_category("Nazirah", vision="seeing")
memory_cat = add_category("Hifz", vision="memory")
before_reviews = con.execute("SELECT count(*) FROM reviews").fetchone()[0]
for page, cat, date in [
    (1, memory_cat, "2026-08-02"),
    (2, memory_cat, "2026-08-03"),
    (2, memory_cat, "2026-08-06"),   # re-read: same page, later day
    (2, seeing_cat, "2026-08-01"),   # the other side's reading of the same page
    (30, memory_cat, "2026-08-04"),  # outside the range below
]:
    con.execute("INSERT INTO reviews (page, category_id, vision, rating, date)"
                " VALUES (?,?,'memory',3,?)", (page, cat, date))


def tracked(cat, lo, hi):
    """Mirrors trackedPagesQuery."""
    return con.execute(
        "SELECT page, min(date) FROM reviews WHERE category_id=? AND page BETWEEN ? AND ?"
        " GROUP BY page ORDER BY page", (cat, lo, hi)).fetchall()


rows = tracked(memory_cat, 1, 21)
check("one row per page, however often it was read", [r[0] for r in rows], [1, 2])
# The pace is "how fast is this range being covered", so a page counts on the day
# it was first done. Dating it by the re-read would make revision look like
# progress and push the forecast out every time an old page came round again.
check("each page is dated by its first reading, not its last",
      dict(rows)[2], "2026-08-03")
check("work outside the range is not in it", [r[0] for r in tracked(memory_cat, 1, 21)], [1, 2])
check("and the same page under another category is not either",
      [r[0] for r in tracked(seeing_cat, 1, 21)], [2])
check("progress is simply how many rows come back", len(tracked(memory_cat, 1, 604)), 3)

con.execute("DELETE FROM categories WHERE id IN (?,?)", (seeing_cat, memory_cat))
check("reviews outlive the category they were filed under",
      con.execute("SELECT count(*) FROM reviews").fetchone()[0], before_reviews + 5)
con.execute("DELETE FROM reviews")

print("\n— the write path honours counts_toward_strength —")
# Mirrors logReview(): reviews are always appended, page_state only when the
# category counts toward strength. This is the guarantee the vision toggle and
# the "reading with sight" use case both rest on.
con.execute("DELETE FROM reviews")
con.execute("DELETE FROM page_state")
con.execute("DELETE FROM categories")

strong_cat = add_category("From memory", counts_toward_strength=1)
sight_cat = add_category("With sight", counts_toward_strength=0)


def log(pages, category_id, counts, vision="memory", rating=3, date="2026-07-30",
        half_life=10.0, due="2026-08-06"):
    for page in pages:
        add_review(page, category_id, vision=vision, rating=rating, date=date)
        if counts:
            con.execute(
                "INSERT INTO page_state VALUES (?,?,?,?,?,1,0,?)"
                " ON CONFLICT(page, vision) DO UPDATE SET last_date=excluded.last_date,"
                " rating=excluded.rating, half_life=excluded.half_life,"
                " reps=page_state.reps+1, due_date=excluded.due_date",
                (page, vision, date, rating, half_life, due),
            )


log([300, 301], strong_cat, counts=True)
check("a strength category writes page_state",
      con.execute("SELECT count(*) FROM page_state").fetchone()[0], 2)

log([400, 401], sight_cat, counts=False)
check("a no-strength category still records reviews",
      con.execute("SELECT count(*) FROM reviews WHERE category_id=?", (sight_cat,)).fetchone()[0], 2)
check("a no-strength category leaves page_state untouched",
      con.execute("SELECT count(*) FROM page_state WHERE page IN (400,401)").fetchone()[0], 0)
check("total page_state rows unchanged by the sight log",
      con.execute("SELECT count(*) FROM page_state").fetchone()[0], 2)

# Logging the same page again must update the schedule in place, not duplicate it.
log([300], strong_cat, counts=True, date="2026-08-06", half_life=22.0, due="2026-08-22")
check("re-logging a page updates its schedule in place",
      con.execute("SELECT count(*) FROM page_state WHERE page=300 AND vision='memory'").fetchone()[0], 1)
check("the schedule advanced",
      con.execute("SELECT last_date, half_life, reps FROM page_state"
                  " WHERE page=300 AND vision='memory'").fetchone(), ("2026-08-06", 22.0, 2))
check("history kept both reviews of page 300",
      con.execute("SELECT count(*) FROM reviews WHERE page=300").fetchone()[0], 2)

# The same page in the other vision is a separate schedule entirely.
log([300], strong_cat, counts=True, vision="seeing", date="2026-07-30", half_life=5.0,
    due="2026-08-04")
check("the same page holds separate memory and seeing schedules",
      con.execute("SELECT count(*) FROM page_state WHERE page=300").fetchone()[0], 2)
check("memory and seeing half-lives are independent",
      sorted(r[0] for r in con.execute(
          "SELECT half_life FROM page_state WHERE page=300")), [5.0, 22.0])

print("\n— daily totals drive streaks and the heatmap —")
con.execute("DELETE FROM reviews")
for d, n in [("2026-07-28", 3), ("2026-07-29", 5), ("2026-07-30", 2)]:
    log(list(range(1, n + 1)), strong_cat, counts=False, date=d)
check("pages per day",
      [tuple(r) for r in con.execute(
          "SELECT date, count(*) FROM reviews GROUP BY date ORDER BY date")],
      [("2026-07-28", 3), ("2026-07-29", 5), ("2026-07-30", 2)])

print("\n— memorized pages upsert rather than duplicate —")
JUZ_1 = list(range(1, 22))


def mark(pages, value, date="2026-07-30"):
    """Mirrors setMemorized()'s insert ... on conflict do update."""
    con.executemany(
        "INSERT INTO memorized (page, memorized, memorized_date) VALUES (?,?,?)"
        " ON CONFLICT(page) DO UPDATE SET memorized=excluded.memorized,"
        " memorized_date=excluded.memorized_date",
        [(p, 1 if value else 0, date if value else None) for p in pages],
    )


mark(JUZ_1, True)
check("marking juz 1 records 21 pages",
      con.execute("SELECT count(*) FROM memorized WHERE memorized=1").fetchone()[0], 21)
# Re-marking must not raise or duplicate — juz taps overlap page taps constantly.
mark(JUZ_1, True)
check("re-marking the same juz does not duplicate",
      con.execute("SELECT count(*) FROM memorized").fetchone()[0], 21)
mark([5], False)
check("unmarking keeps the row but clears the flag",
      con.execute("SELECT memorized, memorized_date FROM memorized WHERE page=5").fetchone(),
      (0, None))
check("unmarking one page leaves the rest",
      con.execute("SELECT count(*) FROM memorized WHERE memorized=1").fetchone()[0], 20)
check("page is the primary key",
      con.execute("SELECT count(*) FROM memorized WHERE page=5").fetchone()[0], 1)

print("\n— settings are a single-row-per-key bag —")
con.execute("INSERT INTO settings VALUES ('onboarded','true')"
            " ON CONFLICT(key) DO UPDATE SET value=excluded.value")
con.execute("INSERT INTO settings VALUES ('onboarded','true')"
            " ON CONFLICT(key) DO UPDATE SET value=excluded.value")
check("upserting a setting twice keeps one row",
      con.execute("SELECT count(*) FROM settings WHERE key='onboarded'").fetchone()[0], 1)

print("\n— clearing logged data is scoped, and page_state follows the reviews —")
# Mirrors clearLoggedData() in src/db/reset.ts: collect the affected pages, delete
# only the reviews in scope, then rebuild page_state for those pages from what
# survives. The half-life arithmetic is jest's job (replaySchedule); what has to
# hold *here* is that the SQL deletes exactly the intended rows and that a page
# keeping some history keeps a schedule while a page losing all of it loses one.
con.execute("DELETE FROM reviews")
con.execute("DELETE FROM page_state")
con.execute("DELETE FROM categories")

sabaq = add_category("Sabaq", counts_toward_strength=1)
dour = add_category("Dour", counts_toward_strength=1)
sight = add_category("With sight", counts_toward_strength=0)


def recompute(pages):
    """The replay step: rebuild each (page, vision) from surviving reviews."""
    for page in pages:
        for vision in ("memory", "seeing"):
            rows = con.execute(
                "SELECT r.rating, r.date FROM reviews r"
                " JOIN categories c ON c.id = r.category_id"
                " WHERE r.page=? AND r.vision=? AND c.counts_toward_strength=1"
                " ORDER BY r.date, r.created_at",
                (page, vision),
            ).fetchall()
            if not rows:
                con.execute("DELETE FROM page_state WHERE page=? AND vision=?", (page, vision))
                continue
            con.execute(
                "INSERT INTO page_state VALUES (?,?,?,?,?,?,0,?)"
                " ON CONFLICT(page, vision) DO UPDATE SET last_date=excluded.last_date,"
                " rating=excluded.rating, reps=excluded.reps",
                (page, vision, rows[-1][1], rows[-1][0], 10.0, len(rows), "2026-08-09"),
            )


def clear(category_id=None, pages=None):
    """Scoped delete. Returns the pages whose schedules were rebuilt."""
    where, args = [], []
    if category_id is not None:
        where.append("category_id=?")
        args.append(category_id)
    if pages is not None:
        where.append(f"page IN ({','.join('?' * len(pages))})")
        args.extend(pages)
    sql = (" WHERE " + " AND ".join(where)) if where else ""
    affected = [r[0] for r in con.execute(f"SELECT DISTINCT page FROM reviews{sql}", args)]
    deleted = con.execute(f"DELETE FROM reviews{sql}", args).rowcount
    recompute(affected)
    return affected, deleted


# Page 300: two categories build strength on it from memory, plus a review read
# with sight, which is the other vision and builds no strength.
log([300], sabaq, counts=True, date="2026-07-28")
log([300], dour, counts=True, date="2026-07-29")
log([300], sight, counts=False, vision="seeing", date="2026-07-30")
# Page 301: only Sabaq. Page 302: only Dour, and must be left alone throughout.
log([301], sabaq, counts=True, date="2026-07-28")
log([302], dour, counts=True, date="2026-07-28")
recompute([300, 301, 302])

affected, deleted = clear(category_id=sabaq, pages=[300])
check("clearing one category on one page deletes just that review", deleted, 1)
check("only the scoped page was recomputed", affected, [300])
check("the page keeps a schedule because another category still has history",
      con.execute("SELECT reps FROM page_state WHERE page=300 AND vision='memory'").fetchone(), (1,))
check("the surviving review is the one from the other category",
      [r[0] for r in con.execute(
          "SELECT category_id FROM reviews WHERE page=300 AND vision='memory'")], [dour])
check("a sight review on the same page is untouched",
      con.execute("SELECT count(*) FROM reviews WHERE page=300 AND category_id=?",
                  (sight,)).fetchone()[0], 1)
check("the same category on another page is untouched",
      con.execute("SELECT count(*) FROM reviews WHERE page=301 AND category_id=?",
                  (sabaq,)).fetchone()[0], 1)

# Now clear the last strength review on page 300: its schedule must disappear, so
# the Wall tile goes blank rather than keeping a stale strength.
clear(category_id=dour, pages=[300])
check("a page with no strength history left loses its schedule row",
      con.execute("SELECT count(*) FROM page_state WHERE page=300").fetchone()[0], 0)
check("the sight review still survives with no schedule",
      con.execute("SELECT count(*) FROM reviews WHERE page=300").fetchone()[0], 1)

# Scope by page across every category.
clear(pages=[301])
check("clearing a page hits every category on it",
      con.execute("SELECT count(*) FROM reviews WHERE page=301").fetchone()[0], 0)
check("page 302 is still logged after all the scoped clears",
      con.execute("SELECT count(*) FROM reviews WHERE page=302").fetchone()[0], 1)
check("page 302 still has its schedule",
      con.execute("SELECT count(*) FROM page_state WHERE page=302").fetchone()[0], 1)

# Empty scope = everything.
clear()
check("an empty scope clears every review",
      con.execute("SELECT count(*) FROM reviews").fetchone()[0], 0)
check("and leaves no orphaned schedules",
      con.execute("SELECT count(*) FROM page_state").fetchone()[0], 0)
check("while categories survive the clear",
      con.execute("SELECT count(*) FROM categories").fetchone()[0], 3)

print("\n— correcting a single entry —")
# Mirrors deleteReview / updateReviewPage in src/db/reviews.ts. `reviews` was
# built append-only; these paths break that on purpose, so what has to hold here
# is that they touch exactly one row and that everything derived from it follows.
con.execute("DELETE FROM reviews")
con.execute("DELETE FROM page_state")
con.execute("DELETE FROM categories")
fix_cat = add_category("Sabaq", counts_toward_strength=1)
other_cat = add_category("Dour", counts_toward_strength=1)

# Undo hands back the ids it inserted and later deletes by them. If SQLite ever
# handed a fresh row an id a deleted row had used, an undo held across that
# reuse would delete a stranger's entry. AUTOINCREMENT is what rules that out,
# so it is asserted rather than assumed.
check("reviews.id is AUTOINCREMENT, which undo depends on",
      "AUTOINCREMENT" in con.execute(
          "SELECT sql FROM sqlite_master WHERE name='reviews'").fetchone()[0].upper(), True)
add_review(500, fix_cat)
burned = con.execute("SELECT last_insert_rowid()").fetchone()[0]
con.execute("DELETE FROM reviews WHERE id=?", (burned,))
add_review(500, fix_cat)
check("and an id is never handed out twice",
      con.execute("SELECT last_insert_rowid()").fetchone()[0] > burned, True)

con.execute("DELETE FROM reviews")
add_review(100, fix_cat, date="2026-07-30")
first = con.execute("SELECT last_insert_rowid()").fetchone()[0]
add_review(101, fix_cat, date="2026-07-30")
add_review(100, other_cat, date="2026-07-30")
recompute([100, 101])

check("a page read by two categories has two entries",
      con.execute("SELECT count(*) FROM reviews WHERE page=100").fetchone()[0], 2)
con.execute("DELETE FROM reviews WHERE id=?", (first,))
recompute([100])
check("deleting by id removes exactly one of them",
      con.execute("SELECT count(*) FROM reviews WHERE page=100").fetchone()[0], 1)
check("the other category's entry on the same page survives",
      con.execute("SELECT category_id FROM reviews WHERE page=100").fetchone()[0], other_cat)
check("the page keeps a schedule while any history remains",
      con.execute("SELECT reps FROM page_state WHERE page=100 AND vision='memory'").fetchone(), (1,))
check("and the neighbouring page is untouched",
      con.execute("SELECT count(*) FROM reviews WHERE page=101").fetchone()[0], 1)

# Deleting the last review of a page must take its schedule with it, or the wall
# keeps a strength granted by a review that no longer exists.
con.execute("DELETE FROM reviews WHERE page=100")
recompute([100])
check("losing the last entry on a page loses its schedule too",
      con.execute("SELECT count(*) FROM page_state WHERE page=100").fetchone()[0], 0)

# — moving an entry to another page —
con.execute("DELETE FROM reviews")
con.execute("DELETE FROM page_state")
add_review(200, fix_cat, date="2026-07-30")
moved = con.execute("SELECT last_insert_rowid()").fetchone()[0]
was = con.execute("SELECT created_at, category_id, vision, date FROM reviews WHERE id=?",
                  (moved,)).fetchone()
con.execute("UPDATE reviews SET page=? WHERE id=?", (201, moved))
recompute([200, 201])
check("an entry can be moved to the page it should have been",
      con.execute("SELECT page FROM reviews WHERE id=?", (moved,)).fetchone()[0], 201)
# `date` is the day the pace is measured on. Rewriting it while fixing
# a page number would move a page from one day's reading to another's as a side
# effect, which is the kind of bug nobody would connect back to this screen.
check("and its created_at, category, vision and date are left alone",
      con.execute("SELECT created_at, category_id, vision, date FROM reviews WHERE id=?",
                  (moved,)).fetchone(), was)
check("the page it left has no schedule",
      con.execute("SELECT count(*) FROM page_state WHERE page=200").fetchone()[0], 0)
check("and the page it arrived on has one",
      con.execute("SELECT count(*) FROM page_state WHERE page=201").fetchone()[0], 1)

# — why a move onto an occupied page merges instead —
con.execute("DELETE FROM reviews")
add_review(300, fix_cat, date="2026-07-30")
dup = con.execute("SELECT last_insert_rowid()").fetchone()[0]
add_review(301, fix_cat, date="2026-07-30")
day_count = "SELECT count(*) FROM reviews WHERE category_id=? AND date='2026-07-30'"
check("two pages read that day count as two", con.execute(day_count, (fix_cat,)).fetchone()[0], 2)
con.execute("UPDATE reviews SET page=301 WHERE id=?", (dup,))
check("moving one onto the other would show one page read as two",
      con.execute(day_count, (fix_cat,)).fetchone()[0], 2)
con.execute("DELETE FROM reviews WHERE id=?", (dup,))
check("so updateReviewPage deletes the entry instead, and the day is honest again",
      con.execute(day_count, (fix_cat,)).fetchone()[0], 1)

# — the bookmark left standing on a deleted page —
con.execute("DELETE FROM reviews")
con.execute("UPDATE categories SET bookmark_page=42, bookmark_surah=2, bookmark_ayah=141,"
            " last_read_at='2026-07-30T10:00:00.000Z' WHERE id=?", (fix_cat,))
add_review(41, fix_cat, date="2026-07-29")
add_review(42, fix_cat, date="2026-07-30")
stranded = con.execute("SELECT last_insert_rowid()").fetchone()[0]
con.execute("DELETE FROM reviews WHERE id=?", (stranded,))
survivor = con.execute(
    "SELECT page, created_at FROM reviews WHERE category_id=?"
    " ORDER BY date DESC, created_at DESC, id DESC LIMIT 1", (fix_cat,)).fetchone()
check("the fallback is the newest entry left under that category", survivor[0], 41)
con.execute("UPDATE categories SET bookmark_page=?, last_read_at=? WHERE id=?",
            (survivor[0], survivor[1], fix_cat))
check("so the bookmark lands on it",
      con.execute("SELECT bookmark_page FROM categories WHERE id=?",
                  (fix_cat,)).fetchone()[0], 41)

# Emptying the category has to leave it looking exactly like a fresh one, or
# Today shows a card pointing at a page that no longer exists.
con.execute("DELETE FROM reviews WHERE category_id=?", (fix_cat,))
check("and with nothing left, there is no fallback",
      con.execute("SELECT count(*) FROM reviews WHERE category_id=?", (fix_cat,)).fetchone()[0], 0)
con.execute("UPDATE categories SET bookmark_page=NULL, bookmark_surah=NULL, bookmark_ayah=NULL,"
            " last_read_at=NULL WHERE id=?", (fix_cat,))
fresh_shape = add_category("Untouched")
check("an emptied category matches an untouched one",
      con.execute("SELECT bookmark_page, bookmark_surah, bookmark_ayah, last_read_at"
                  " FROM categories WHERE id=?", (fix_cat,)).fetchone(),
      con.execute("SELECT bookmark_page, bookmark_surah, bookmark_ayah, last_read_at"
                  " FROM categories WHERE id=?", (fresh_shape,)).fetchone())

print("\n— a reading nobody judged —")
# `rating` is nullable since 0011, and the null is the point: reading records
# itself without asking, so most rows carry no verdict and used to hold a 3 they
# had not earned. The history screen shows a rating only where there is one, and
# the app can offer to rate a page only if it can tell the two apart.
con.execute("DELETE FROM reviews")
unjudged = add_category("Unjudged")
con.execute("INSERT INTO reviews (page, category_id, vision, rating, date)"
            " VALUES (5,?, 'memory', NULL, '2026-07-30')", (unjudged,))
check("a review may carry no verdict at all",
      con.execute("SELECT rating FROM reviews WHERE page=5").fetchone()[0], None)
con.execute("UPDATE reviews SET rating=2 WHERE page=5")
check("and one can be given afterwards",
      con.execute("SELECT rating FROM reviews WHERE page=5").fetchone()[0], 2)
con.execute("UPDATE reviews SET rating=NULL WHERE page=5")
check("and taken back off again",
      con.execute("SELECT rating FROM reviews WHERE page=5").fetchone()[0], None)
# The two columns that were declared in the first migration and never written
# until now. Nothing about them changed in 0011; this pins that they work.
con.execute("UPDATE reviews SET mistakes = mistakes + 3, seconds = coalesce(seconds,0) + 90"
            " WHERE page=5")
check("slips and a duration accumulate rather than overwrite",
      con.execute("SELECT mistakes, seconds FROM reviews WHERE page=5").fetchone(), (3, 90))
con.execute("UPDATE reviews SET mistakes = mistakes + 1, seconds = coalesce(seconds,0) + 30"
            " WHERE page=5")
check("a second visit adds to both",
      con.execute("SELECT mistakes, seconds FROM reviews WHERE page=5").fetchone(), (4, 120))
con.execute("DELETE FROM reviews")
con.execute("DELETE FROM categories WHERE id=?", (unjudged,))

print("\n— reorder keeps sort_order dense —")
con.execute("DELETE FROM categories")
ids = [add_category(f"C{i}", sort_order=i) for i in range(4)]
# Swap the first two the way moveCategory renumbers the whole list.
order = [ids[1], ids[0], ids[2], ids[3]]
for i, cid in enumerate(order):
    con.execute("UPDATE categories SET sort_order=? WHERE id=?", (i, cid))
check("sort_order is 0..n-1 with no gaps",
      [r[0] for r in con.execute("SELECT sort_order FROM categories ORDER BY sort_order")],
      [0, 1, 2, 3])
check("the moved category is first",
      con.execute("SELECT id FROM categories ORDER BY sort_order").fetchone()[0], ids[1])

print("\n— upgrading a phone that already has data —")
# Every check above runs against a database built by replaying every migration
# onto nothing, which is the one case where 0002's data carry-over does nothing
# at all. This replays 0000-0001, puts real rows in, *then* upgrades — the
# actual thing that happens on a user's phone.
old = fresh(migrations[:2])
old.execute("INSERT INTO categories (name, color, icon, vision, goal_from, goal_to)"
            " VALUES ('Muraja''ah','#C99A3B','repeat-outline','memory',582,604)")
old.execute("INSERT INTO categories (name, color, icon, vision, goal_from, goal_to, daily_goal)"
            " VALUES ('Sabaq','#2E7D5B','book-outline','memory',1,604,2)")
# Two names was the old shape. The third row is the one that matters to 0006:
# blank Latin name, Arabic only — the only row a plain DROP COLUMN would leave
# with no name at all. A restored backup could carry exactly this.
old.execute("INSERT INTO categories (name, name_ar, color, icon, vision, goal_from, goal_to)"
            " VALUES ('','\u0633\u0628\u0642','#2E7D5B','book-outline','memory',1,604)")
old.execute("INSERT INTO reviews (page, category_id, vision, rating, date)"
            " VALUES (600,1,'memory',3,'2026-08-01')")
old.execute("INSERT INTO goals (type, target, start_date) VALUES ('weekly_total',50,'2026-08-01')")
apply(old, migrations[2:])

# Checked against `category_ranges`, which is where 0008 put it and where it
# still is after 0011 dropped the columns it came from. Asserting on the source
# columns would only have proved that a dead column still held a copy.
check("a range the user chose becomes a row of its own",
      old.execute("SELECT from_page, to_page FROM category_ranges r"
                  " JOIN categories c ON c.id = r.category_id"
                  " WHERE c.name = \"Muraja'ah\"").fetchone(),
      (582, 604))
check("the old whole-mushaf default becomes no row at all",
      old.execute("SELECT count(*) FROM category_ranges r"
                  " JOIN categories c ON c.id = r.category_id"
                  " WHERE c.name = 'Sabaq'").fetchone()[0], 0)
check("logged reviews survive the upgrade",
      old.execute("SELECT count(*) FROM reviews").fetchone()[0], 1)
check("a category has one name column now",
      [r[1] for r in old.execute("PRAGMA table_info(categories)") if r[1].startswith("name")],
      ["name"])
# The whole point of hand-writing the UPDATE into 0006: a row whose only name was
# the Arabic one keeps it rather than losing it with the column.
check("an Arabic-only name is promoted rather than dropped",
      old.execute("SELECT name FROM categories WHERE id=3").fetchone()[0], "\u0633\u0628\u0642")
check("and a category that had both keeps the one it was known by",
      old.execute("SELECT name FROM categories WHERE id=2").fetchone()[0], "Sabaq")
check("last_read_at starts empty on existing rows",
      old.execute("SELECT count(*) FROM categories WHERE last_read_at IS NULL").fetchone()[0], 3)
check("the goals table is gone from an upgraded phone too",
      [r[0] for r in old.execute(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='goals'")], [])
# Dropping a table the old build wrote to must not take anything else with it.
check("and dropping it left the categories and reviews standing",
      old.execute("SELECT count(*) FROM categories").fetchone()[0], 3)
check("the ayah ends arrive empty, which reads as a range named some other way",
      old.execute("SELECT count(*) FROM category_ranges WHERE from_surah IS NULL"
                  " AND to_ayah IS NULL").fetchone()[0], 1)
# 0007. Every existing category has to land on its *first* time through the
# range, counting from the beginning of its history — an upgraded phone that
# came back reading "round 2, nothing read yet" would look like the app had
# thrown the user's progress away.
check("an upgraded category is on round 1, counting every page it ever logged",
      old.execute("SELECT count(*) FROM categories WHERE round = 1"
                  " AND round_from = 0").fetchone()[0], 3)
check("and its pages are still on the right side of the round watermark",
      old.execute("SELECT count(*) FROM reviews r JOIN categories c ON c.id = r.category_id"
                  " WHERE r.id > c.round_from").fetchone()[0], 1)
check("nobody is reminded until they ask to be",
      old.execute("SELECT count(*) FROM categories WHERE remind_at IS NULL").fetchone()[0], 3)

# 0008's hand-written half. The range a user had is the thing they would notice
# missing first, and it now lives in another table entirely — so the carry-over
# is checked on the upgrade path, not just on a fresh database.
check("the range an upgraded category had becomes its first row",
      old.execute("SELECT from_page, to_page FROM category_ranges cr"
                  " JOIN categories c ON c.id = cr.category_id"
                  " WHERE c.name = \"Muraja'ah\"").fetchone(), (582, 604))
check("a category that had no range gets no row, which is how it says 'the whole mushaf'",
      old.execute("SELECT count(*) FROM category_ranges cr"
                  " JOIN categories c ON c.id = cr.category_id"
                  " WHERE c.name = 'Sabaq'").fetchone()[0], 0)
check("no range is invented for anyone else either",
      old.execute("SELECT count(*) FROM category_ranges").fetchone()[0], 1)
# Archiving is gone, and the screen that could un-archive went with it. 0008 set
# every row back to 0 so nothing could be stranded invisible; 0011 removed the
# column outright, which is the check that matters now.
check("the ten dead columns are gone from an upgraded phone",
      [r[1] for r in old.execute("PRAGMA table_info(categories)")
       if r[1] in ("goal_from", "goal_to", "track_from", "track_to", "track_from_surah",
                   "track_from_ayah", "track_to_surah", "track_to_ayah",
                   "resume_page", "archived")], [])

# 0009. A target that predates the column has to start owing pages *today* — the
# app was not counting before now, so any earlier date would greet the user with
# a debt they had no way to see coming, and a null would leave a set target with
# no baseline to be behind of.
check("an existing target starts its debt clock on the day of the upgrade",
      old.execute("SELECT daily_goal_from FROM categories WHERE name = 'Sabaq'").fetchone()[0],
      datetime.date.today().isoformat())
check("and a category with no target gets no start date",
      old.execute("SELECT count(*) FROM categories WHERE daily_goal = 0"
                  " AND daily_goal_from IS NOT NULL").fetchone()[0], 0)

print("\n— starting the next round hides nothing —")
# The round is a watermark on review ids, not a delete. What the tracking screen
# counts changes; what the history holds does not.
round_cat = add_category("Muraja'ah")
for page in (1, 2, 3):
    add_review(page, round_cat)
before = con.execute("SELECT count(*) FROM reviews WHERE category_id = ?",
                     (round_cat,)).fetchone()[0]
con.execute("UPDATE categories SET round = round + 1,"
            " round_from = (SELECT coalesce(max(id), 0) FROM reviews),"
            " bookmark_page = NULL, bookmark_surah = NULL, bookmark_ayah = NULL"
            " WHERE id = ?", (round_cat,))
check("the new round starts empty",
      con.execute("SELECT count(*) FROM reviews r JOIN categories c ON c.id = r.category_id"
                  " WHERE c.id = ? AND r.id > c.round_from", (round_cat,)).fetchone()[0], 0)
check("but every page ever read is still there",
      con.execute("SELECT count(*) FROM reviews WHERE category_id = ?",
                  (round_cat,)).fetchone()[0], before)
check("and the bookmark went back to nowhere, not to the end",
      con.execute("SELECT bookmark_page FROM categories WHERE id = ?",
                  (round_cat,)).fetchone()[0], None)

# The duplicate check `recordPageRead` runs, exactly as it runs it. It used to
# ask "has this category logged this page today", full stop — so finishing a
# range in the morning, starting the next round and reading the same pages after
# 'asr recorded nothing at all: every page looked like a duplicate of itself.
# The round watermark is what tells the two readings apart.
same_day = con.execute("SELECT date FROM reviews WHERE category_id = ? LIMIT 1",
                       (round_cat,)).fetchone()[0]
check("the same page read again in a new round is not yesterday's duplicate",
      con.execute("SELECT count(DISTINCT page) FROM reviews r"
                  " JOIN categories c ON c.id = r.category_id"
                  " WHERE c.id = ? AND r.date = ? AND r.id > c.round_from"
                  " AND r.page IN (1, 2, 3)", (round_cat, same_day)).fetchone()[0], 0)
add_review(1, round_cat, date=same_day)
check("and once it is read it counts, on the same day, in the new round",
      con.execute("SELECT count(DISTINCT page) FROM reviews r"
                  " JOIN categories c ON c.id = r.category_id"
                  " WHERE c.id = ? AND r.date = ? AND r.id > c.round_from",
                  (round_cat, same_day)).fetchone()[0], 1)
check("without losing the copy the first round left behind",
      con.execute("SELECT count(*) FROM reviews WHERE category_id = ? AND page = 1",
                  (round_cat,)).fetchone()[0], 2)

print("\n— clearing can be scoped to one round —")
# What the Clear screen now asks, in the SQL `roundClause` builds: one clause per
# category, `id > round_from`. Both readings of the same table are true, and the
# screen's whole contract is that the tiles, the counts and the delete answer the
# *same* one — the user's report was a wall painting a finished round as the
# current one: "it shows that i have read it all but infact i have read it in 1
# round not in second round".
this_round = ("SELECT count(DISTINCT r.page) FROM reviews r"
              " JOIN categories c ON c.id = r.category_id"
              " WHERE c.id = ? AND r.id > c.round_from")
every_round = "SELECT count(DISTINCT page) FROM reviews WHERE category_id = ?"
check("the wall for this round shows only what this round has read",
      con.execute(this_round, (round_cat,)).fetchone()[0], 1)
check("and for every round it still shows the lot",
      con.execute(every_round, (round_cat,)).fetchone()[0], 3)

deleted = con.execute(
    "DELETE FROM reviews WHERE id IN (SELECT r.id FROM reviews r"
    " JOIN categories c ON c.id = r.category_id"
    " WHERE c.id = ? AND r.id > c.round_from)", (round_cat,)).rowcount
check("clearing this round deletes exactly what it showed", deleted, 1)
check("and the rounds before it are still there",
      con.execute(every_round, (round_cat,)).fetchone()[0], 3)
check("with this round back to empty",
      con.execute(this_round, (round_cat,)).fetchone()[0], 0)

print("\n— a daily target may be a fraction of a page —")
# `daily_goal` is declared INTEGER, and SQLite's INTEGER affinity keeps a value
# it cannot convert losslessly as a REAL. The target stepper offers half a page,
# so this pins that the column really does hand 0.5 back — a silent truncation
# to 0 would read as "no target" and take the plan card with it.
con.execute("UPDATE categories SET daily_goal = 0.5 WHERE id = ?", (round_cat,))
check("half a page a day survives the column it is stored in",
      con.execute("SELECT daily_goal FROM categories WHERE id = ?",
                  (round_cat,)).fetchone()[0], 0.5)
# A target can now be typed, in pages or in lines, so it is no longer only
# halves that have to survive: eight lines of a fifteen-line page is 0.53, and a
# tenth of a page is a target somebody holding down a long range really sets.
for target in (0.53, 0.1, 1.53):
    con.execute("UPDATE categories SET daily_goal = ? WHERE id = ?", (target, round_cat))
    check(f"a target of {target} a day survives the column it is stored in",
          con.execute("SELECT daily_goal FROM categories WHERE id = ?",
                      (round_cat,)).fetchone()[0], target)
con.execute("UPDATE categories SET daily_goal = 2 WHERE id = ?", (round_cat,))
check("and a whole number still comes back a whole number",
      con.execute("SELECT daily_goal FROM categories WHERE id = ?",
                  (round_cat,)).fetchone()[0], 2)

print("\n— a page read a few lines at a time —")
# `page_credit` holds what a sitting earned towards a page that is not logged
# yet, for a target of less than a page a day. See `src/lib/credit.ts`.
credit_cat = add_category("Sabaq lines", vision="memory")
con.execute("INSERT INTO page_credit (category_id, page, earned, day) VALUES (?,?,?,?)",
            (credit_cat, 42, 0.2, "2026-09-11"))
check("a fifth of a page survives the column it is stored in",
      con.execute("SELECT earned FROM page_credit WHERE category_id = ? AND page = ?",
                  (credit_cat, 42)).fetchone()[0], 0.2)

# One row per page per category: a second sitting updates the share, it does not
# add a second one. The primary key is what makes `onConflictDoUpdate` an update.
try:
    con.execute("INSERT INTO page_credit (category_id, page, earned) VALUES (?,?,?)",
                (credit_cat, 42, 0.4))
    check("one credit per page per category", "inserted a duplicate", "rejected")
except sqlite3.IntegrityError:
    check("one credit per page per category", "rejected", "rejected")

con.execute("INSERT INTO page_credit (category_id, page, earned, day)"
            " VALUES (?,?,?,?) ON CONFLICT (category_id, page)"
            " DO UPDATE SET earned = excluded.earned, day = excluded.day",
            (credit_cat, 42, 0.4, "2026-09-12"))
check("and a later sitting adds to the share rather than to the table",
      con.execute("SELECT earned, day FROM page_credit WHERE category_id = ? AND page = ?",
                  (credit_cat, 42)).fetchone(), (0.4, "2026-09-12"))

# The same page under two categories is two separate pieces of work — Seeing and
# Memory keep separate lists, and so do their credits.
other_cat = add_category("Muraja'ah lines", vision="seeing")
con.execute("INSERT INTO page_credit (category_id, page, earned) VALUES (?,?,?)",
            (other_cat, 42, 0.1))
check("two categories may each be part-way through the same page",
      con.execute("SELECT count(*) FROM page_credit WHERE page = 42").fetchone()[0], 2)

# The declared cascade does fire here, because this script turns foreign keys on
# — the app does not, which is why `removeCategory` deletes these rows itself.
con.execute("DELETE FROM page_credit WHERE category_id = ?", (credit_cat,))
check("and clearing one category's credits leaves the other's",
      con.execute("SELECT count(*) FROM page_credit").fetchone()[0], 1)

print("\n— lines on a page already logged are not counted twice —")
# 0013 drops credits standing on pages this round has already logged whole: the
# page counted as a page and again as its lines. Built on the schema before it,
# with the rows the old code wrote, then the migration run over them.
pre = fresh(migrations_before("0013_"))
pre.execute("INSERT INTO categories (id, name, color, icon, round_from) VALUES (1,'Daily','#2E7D5B','book-outline',0)")
pre.execute("INSERT INTO categories (id, name, color, icon, round_from) VALUES (2,'Sabaq','#2E7D5B','book-outline',0)")
for page in (10, 38):
    pre.execute("INSERT INTO reviews (page, category_id, vision, date) VALUES (?,1,'memory','2026-09-30')", (page,))
# An earlier round's reading of page 5 does not make page 5 logged in this one.
pre.execute("INSERT INTO reviews (page, category_id, vision, date) VALUES (5,1,'memory','2026-09-01')")
pre.execute("UPDATE categories SET round_from = (SELECT max(id) FROM reviews WHERE page = 5) WHERE id = 1")
pre.execute("DELETE FROM reviews WHERE page IN (10, 38)")
for page in (10, 38):
    pre.execute("INSERT INTO reviews (page, category_id, vision, date) VALUES (?,1,'memory','2026-09-30')", (page,))
for cat, page in ((1, 10), (1, 38), (1, 5), (1, 39), (2, 10)):
    pre.execute("INSERT INTO page_credit (category_id, page, earned, day, day_lines) VALUES (?,?,0.93,'2026-09-30',0.93)", (cat, page))
apply(pre, [m for m in migrations if "0013_" in m])
check("credits on pages logged this round are gone, the rest stay",
      sorted(pre.execute("SELECT category_id, page FROM page_credit")), [(1, 5), (1, 39), (2, 10)])

print("\n— a day of lines is a day read —")
# 0014 creates line_days and fills it from what page_credit can still say: each
# part-read page's last day of work, summed per category per day.
pre14 = fresh(migrations_before("0014_"))
pre14.execute("INSERT INTO categories (id, name, color, icon) VALUES (1,'Sabaq','#2E7D5B','book-outline')")
for page, day, lines in ((50, "2026-09-29", 0.93), (370, "2026-09-30", 0.13), (371, "2026-09-30", 0.2), (372, None, 0)):
    pre14.execute("INSERT INTO page_credit (category_id, page, earned, day, day_lines) VALUES (1,?,?,?,?)", (page, max(lines, 0.1), day, lines))
apply(pre14, [m for m in migrations if "0014_" in m])
check("each day worked becomes a day of lines, summed",
      [(d, round(l, 2)) for d, l in pre14.execute("SELECT date, lines FROM line_days ORDER BY date")],
      [("2026-09-29", 0.93), ("2026-09-30", 0.33)])
try:
    pre14.execute("INSERT INTO line_days (category_id, date, lines) VALUES (1, '2026-09-30', 0.5)")
    check("one row per category per day", "inserted a duplicate", "rejected")
except sqlite3.IntegrityError:
    check("one row per category per day", "rejected", "rejected")

print("\n— slips become rows of their own —")
# 0015 turns each review's slip count into that many rows with no line, and
# zeroes the count so nothing reads both.
pre15 = fresh(migrations_before("0015_"))
pre15.execute("INSERT INTO categories (id, name, color, icon, vision) VALUES (1,'Sabaq','#2E7D5B','book-outline','memory')")
for page, mistakes, date in ((476, 3, "2026-10-01"), (477, 0, "2026-10-02"), (453, 1, "2026-10-08")):
    pre15.execute("INSERT INTO reviews (page, category_id, vision, date, mistakes) VALUES (?,1,'memory',?,?)", (page, date, mistakes))
apply(pre15, [m for m in migrations if "0015_" in m])
check("each slip counted becomes one row, with no line",
      sorted(pre15.execute("SELECT page, line, date, category_id, vision FROM slips")),
      [(453, None, "2026-10-08", 1, "memory")] + [(476, None, "2026-10-01", 1, "memory")] * 3)
check("the old counts are zeroed",
      pre15.execute("SELECT sum(mistakes) FROM reviews").fetchone()[0], 0)
pre15.execute("DELETE FROM categories WHERE id=1")
check("deleting the category keeps its slips, unowned",
      pre15.execute("SELECT count(*), max(category_id) FROM slips").fetchone(), (4, None))

print("\n— pages read before today fill the bar but not the day —")
# 0016: a page written down as read on some earlier day is progress, not a
# day's reading. Existing rows are all read the day they say.
pre16 = fresh(migrations_before("0016_"))
pre16.execute("INSERT INTO categories (id, name, color, icon, vision) VALUES (1,'Sabaq','#2E7D5B','book-outline','memory')")
pre16.execute("INSERT INTO reviews (page, category_id, vision, date) VALUES (10,1,'memory','2026-10-09')")
apply(pre16, [m for m in migrations if "0016_" in m])
check("an older row counts as read that day",
      pre16.execute("SELECT earlier FROM reviews").fetchone()[0], 0)
con = fresh()
con.execute("INSERT INTO categories (id, name, color, icon, vision) VALUES (1,'Sabaq','#2E7D5B','book-outline','memory')")
for page, earlier in ((1, 1), (2, 1), (3, 0)):
    con.execute("INSERT INTO reviews (page, category_id, vision, date, earlier) VALUES (?,1,'memory','2026-10-10',?)", (page, earlier))
# Page 1 written down as read before, then read again today for real.
con.execute("INSERT INTO reviews (page, category_id, vision, date, earlier) VALUES (1,1,'memory','2026-10-10',0)")
# The query `trackedPagesQuery` runs.
rows = con.execute(
    "SELECT page, min(date), min(case when earlier = 0 then date end) FROM reviews "
    "WHERE category_id = 1 GROUP BY page ORDER BY page").fetchall()
check("every page fills the bar, only pages read that day carry a read date",
      rows, [(1, "2026-10-10", "2026-10-10"), (2, "2026-10-10", None), (3, "2026-10-10", "2026-10-10")])
check("today's count leaves the earlier pages out",
      con.execute("SELECT count(distinct page) FROM reviews WHERE date = '2026-10-10' AND earlier = 0").fetchone()[0], 2)

print("\n— a past day's pages can be moved to read before —")
# `moveDayToEarlier`: the update is scoped to one day, one category, this round,
# and whole pages — a page logged twice that day moves with both rows.
con = fresh()
con.execute("INSERT INTO categories (id, name, color, icon, vision) VALUES (1,'Sabaq','#2E7D5B','book-outline','memory')")
con.execute("INSERT INTO categories (id, name, color, icon, vision) VALUES (2,'Dour','#2E7D5B','book-outline','memory')")
for page, cat, date in ((1,1,'2026-10-09'), (1,1,'2026-10-09'), (2,1,'2026-10-09'), (3,1,'2026-10-10'), (1,2,'2026-10-09')):
    con.execute("INSERT INTO reviews (page, category_id, vision, date) VALUES (?,?,'memory',?)", (page, cat, date))
day_where = "category_id = 1 AND date = '2026-10-09' AND id > 0 AND earlier = 0"
check("the day's pages are counted once each",
      con.execute(f"SELECT count(distinct page) FROM reviews WHERE {day_where}").fetchone()[0], 2)
con.execute(f"UPDATE reviews SET earlier = 1 WHERE {day_where} AND page IN (1)")
check("both rows of the moved page go, nothing else does",
      con.execute("SELECT page, category_id, date, earlier FROM reviews ORDER BY id").fetchall(),
      [(1,1,'2026-10-09',1), (1,1,'2026-10-09',1), (2,1,'2026-10-09',0), (3,1,'2026-10-10',0), (1,2,'2026-10-09',0)])

print("\n— a slip can name its word —")
# 0019: slips gain a nullable `word` ("surah:ayah:word"). Rows from before keep
# their line and have no word.
pre19 = fresh(migrations_before("0019_"))
pre19.execute("INSERT INTO categories (id, name, color, icon, vision) VALUES (1,'Sabaq','#2E7D5B','book-outline','memory')")
pre19.execute("INSERT INTO slips (category_id, vision, page, line, date) VALUES (1,'memory',3,4,'2026-10-30')")
apply(pre19, [m for m in migrations if "0019_" in m])
pre19.execute("INSERT INTO slips (category_id, vision, page, line, word, date) VALUES (1,'memory',3,2,'2:7:5','2026-11-01')")
check("old slips keep their line and have no word, new ones carry it",
      pre19.execute("SELECT page, line, word FROM slips ORDER BY id").fetchall(),
      [(3, 4, None), (3, 2, '2:7:5')])

print("\n— a hadith can be read again on a later day —")
# 0020: one row per hadith per day, not per hadith for ever. Rows from before stay.
pre20 = fresh(migrations_before("0020_"))
pre20.execute("INSERT INTO hadith_categories (id, name) VALUES (1,'Daily')")
pre20.execute("INSERT INTO hadith_reads (category_id, book, ord, date) VALUES (1,'muslim',5,'2026-11-01')")
apply(pre20, [m for m in migrations if "0020_" in m])
pre20.execute("INSERT INTO hadith_reads (category_id, book, ord, date) VALUES (1,'muslim',5,'2026-11-02')")
check("a later day adds a row, the earlier one stays",
      pre20.execute("SELECT date FROM hadith_reads ORDER BY date").fetchall(),
      [('2026-11-01',), ('2026-11-02',)])
try:
    pre20.execute("INSERT INTO hadith_reads (category_id, book, ord, date) VALUES (1,'muslim',5,'2026-11-02')")
    refused = False
except sqlite3.IntegrityError:
    refused = True
check("the same day twice is refused", refused, True)

print()
if fails:
    print(f"{len(fails)} CHECK(S) FAILED: {', '.join(fails)}")
    sys.exit(1)
print(f"schema verified against SQLite {sqlite3.sqlite_version}")
