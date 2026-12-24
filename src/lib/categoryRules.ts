/**
 * Category decisions that don't touch the database, kept separate from
 * `src/db/categories.ts` so they can be unit-tested without pulling in
 * expo-sqlite (which has no Node build).
 */

/*
 * There was a `removalMode` here, deciding whether removing a category could
 * destroy it or had to archive it instead. Archiving is gone at the user's
 * instruction — "category cannot be archive, replace archive with delete" — and
 * the rule it encoded went with it.
 *
 * What that rule was protecting is protected a better way now. It refused to
 * delete a category with history, on the grounds that the reviews outlive
 * whatever they were filed under; the delete asks instead, and either keeps the
 * pages (unfiled, but still in the history, the streaks and on the wall) or
 * removes them outright. See `removeCategory` in `src/db/categories.ts`.
 */

/*
 * `trackRange` was here, reading a category's one range off its two columns.
 * A category holds a list of them now, in a table of its own, and reading it
 * takes a query rather than a field access — see `spansOf` in `src/lib/range.ts`
 * for the rule this carried: nothing tracked means the whole mushaf.
 */

/*
 * `nextResumePage` was here — the page after the one just logged, wrapping to 1
 * at the end of the mushaf. Nothing ever called it: the `resume_page` column it
 * was written for is kept in step with the bookmark and read by nobody, and the
 * question it was answering ("where does carrying on open?") is now answered
 * where it can be answered properly, by `resumePageOf` in `src/lib/bookmark.ts`.
 * That one knows the category's ranges, so it steps into the next stretch rather
 * than off the end of one, and it knows a hand-typed ayah means the page was
 * left unfinished. Wrapping the whole mushaf back to page 1 was never right for
 * a category that tracks part of it.
 */

// Nothing but the notes above is left here. The empty export keeps this a
// module rather than a script, which `isolatedModules` insists on.
export {};
