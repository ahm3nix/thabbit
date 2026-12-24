DROP TABLE `goals`;--> statement-breakpoint
ALTER TABLE `categories` ADD `track_from` integer;--> statement-breakpoint
ALTER TABLE `categories` ADD `track_to` integer;--> statement-breakpoint
ALTER TABLE `categories` ADD `last_read_at` text;--> statement-breakpoint
--- Hand-written: drizzle-kit generates schema, not intent.
--- Carry a range the user actually chose across to the new tracking columns.
--- A range of 1-604 was the old default, and meant "no range in particular" —
--- which the new columns say as NULL, so it is deliberately not carried over.
UPDATE `categories` SET `track_from` = `goal_from`, `track_to` = `goal_to`
  WHERE NOT (`goal_from` = 1 AND `goal_to` = 604);