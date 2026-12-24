CREATE TABLE `hadith_categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`daily_goal` integer DEFAULT 0 NOT NULL,
	`daily_goal_from` text,
	`bookmark_book` text,
	`bookmark_ord` integer,
	`last_read_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `hadith_reads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category_id` integer NOT NULL,
	`book` text NOT NULL,
	`ord` integer NOT NULL,
	`date` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `hadith_categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hadith_reads_unique_idx` ON `hadith_reads` (`category_id`,`book`,`ord`);--> statement-breakpoint
CREATE TABLE `hadith_spans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category_id` integer NOT NULL,
	`book` text NOT NULL,
	`from_ord` integer NOT NULL,
	`to_ord` integer NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `hadith_categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `hadith_spans_category_idx` ON `hadith_spans` (`category_id`);