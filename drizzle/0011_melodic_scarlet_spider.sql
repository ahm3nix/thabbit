PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`page` integer NOT NULL,
	`category_id` integer,
	`vision` text NOT NULL,
	`rating` integer,
	`mistakes` integer DEFAULT 0 NOT NULL,
	`seconds` integer,
	`date` text NOT NULL,
	`note` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_reviews`("id", "page", "category_id", "vision", "rating", "mistakes", "seconds", "date", "note", "created_at") SELECT "id", "page", "category_id", "vision", "rating", "mistakes", "seconds", "date", "note", "created_at" FROM `reviews`;--> statement-breakpoint
DROP TABLE `reviews`;--> statement-breakpoint
ALTER TABLE `__new_reviews` RENAME TO `reviews`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `reviews_date_idx` ON `reviews` (`date`);--> statement-breakpoint
CREATE INDEX `reviews_page_vision_idx` ON `reviews` (`page`,`vision`);--> statement-breakpoint
CREATE INDEX `reviews_category_idx` ON `reviews` (`category_id`);--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `goal_from`;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `goal_to`;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `track_from`;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `track_to`;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `track_from_surah`;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `track_from_ayah`;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `track_to_surah`;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `track_to_ayah`;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `resume_page`;--> statement-breakpoint
ALTER TABLE `categories` DROP COLUMN `archived`;