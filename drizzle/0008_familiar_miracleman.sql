CREATE TABLE `category_ranges` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category_id` integer NOT NULL,
	`from_page` integer NOT NULL,
	`to_page` integer NOT NULL,
	`from_surah` integer,
	`from_ayah` integer,
	`to_surah` integer,
	`to_ayah` integer,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `category_ranges_category_idx` ON `category_ranges` (`category_id`);--> statement-breakpoint
--
-- Hand-added below this line. Drizzle writes the table; these two carry the data
-- into it, and neither can be expressed as a schema diff.
--
-- 1. Every range a category already had becomes its first row. A category with
--    null on both ends had no range and gets no row, which is exactly how the
--    new table says "the whole mushaf" — so the `WHERE` is the whole of the
--    conversion, not a filter on it. The ayah ends come across unchanged; they
--    are the words the user typed and there is nothing to recompute them from.
--
INSERT INTO `category_ranges`
  (`category_id`, `from_page`, `to_page`, `from_surah`, `from_ayah`, `to_surah`, `to_ayah`, `sort_order`)
SELECT `id`, `track_from`, `track_to`, `track_from_surah`, `track_from_ayah`, `track_to_surah`, `track_to_ayah`, 0
FROM `categories`
WHERE `track_from` IS NOT NULL AND `track_to` IS NOT NULL;--> statement-breakpoint
--
-- 2. Archiving is gone, and a category archived by an older build would
--    otherwise be stranded: nothing lists it, nothing can restore it, and the
--    screen that used to do both no longer exists. Bringing them all back is
--    the only outcome that leaves nothing unreachable.
--
UPDATE `categories` SET `archived` = 0;
