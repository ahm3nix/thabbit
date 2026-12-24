CREATE TABLE `goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`from_page` integer NOT NULL,
	`to_page` integer NOT NULL,
	`from_surah` integer,
	`from_ayah` integer,
	`to_surah` integer,
	`to_ayah` integer,
	`deadline` text,
	`started_at` text DEFAULT (datetime('now')) NOT NULL,
	`completed_at` text,
	`archived` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
