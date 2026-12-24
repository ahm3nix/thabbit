CREATE TABLE `line_days` (
	`category_id` integer NOT NULL,
	`date` text NOT NULL,
	`lines` real DEFAULT 0 NOT NULL,
	PRIMARY KEY(`category_id`, `date`),
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- The days that can still be recovered: each part-read page's last day of work.
-- Earlier line-only days were never written down anywhere.
INSERT INTO `line_days` (`category_id`, `date`, `lines`)
SELECT `category_id`, `day`, sum(`day_lines`) FROM `page_credit`
WHERE `day` IS NOT NULL AND `day_lines` > 0
GROUP BY `category_id`, `day`;
