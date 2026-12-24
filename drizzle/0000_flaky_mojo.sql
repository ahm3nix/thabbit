CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`name_ar` text,
	`color` text NOT NULL,
	`icon` text NOT NULL,
	`daily_goal` integer DEFAULT 0 NOT NULL,
	`resume_page` integer DEFAULT 1 NOT NULL,
	`counts_toward_strength` integer DEFAULT true NOT NULL,
	`rotation` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`target` integer,
	`category_id` integer,
	`start_date` text NOT NULL,
	`end_date` text,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `memorized` (
	`page` integer PRIMARY KEY NOT NULL,
	`memorized` integer DEFAULT true NOT NULL,
	`memorized_date` text
);
--> statement-breakpoint
CREATE TABLE `page_state` (
	`page` integer NOT NULL,
	`vision` text NOT NULL,
	`last_date` text NOT NULL,
	`rating` integer NOT NULL,
	`half_life` real NOT NULL,
	`reps` integer DEFAULT 0 NOT NULL,
	`lapses` integer DEFAULT 0 NOT NULL,
	`due_date` text NOT NULL,
	PRIMARY KEY(`page`, `vision`)
);
--> statement-breakpoint
CREATE INDEX `page_state_due_idx` ON `page_state` (`due_date`);--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`page` integer NOT NULL,
	`category_id` integer,
	`vision` text NOT NULL,
	`rating` integer NOT NULL,
	`mistakes` integer DEFAULT 0 NOT NULL,
	`seconds` integer,
	`date` text NOT NULL,
	`note` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `reviews_date_idx` ON `reviews` (`date`);--> statement-breakpoint
CREATE INDEX `reviews_page_vision_idx` ON `reviews` (`page`,`vision`);--> statement-breakpoint
CREATE INDEX `reviews_category_idx` ON `reviews` (`category_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
