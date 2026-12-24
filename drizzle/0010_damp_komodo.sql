CREATE TABLE `page_credit` (
	`category_id` integer NOT NULL,
	`page` integer NOT NULL,
	`earned` real DEFAULT 0 NOT NULL,
	`day` text,
	PRIMARY KEY(`category_id`, `page`),
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade
);
