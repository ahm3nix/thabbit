ALTER TABLE `categories` ADD `vision` text DEFAULT 'memory' NOT NULL;--> statement-breakpoint
ALTER TABLE `categories` ADD `goal_from` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `categories` ADD `goal_to` integer DEFAULT 604 NOT NULL;--> statement-breakpoint
ALTER TABLE `categories` ADD `bookmark_surah` integer;--> statement-breakpoint
ALTER TABLE `categories` ADD `bookmark_ayah` integer;--> statement-breakpoint
ALTER TABLE `categories` ADD `bookmark_page` integer;