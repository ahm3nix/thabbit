CREATE TABLE `slips` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category_id` integer,
	`vision` text NOT NULL,
	`page` integer NOT NULL,
	`line` integer,
	`date` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `slips_vision_page_idx` ON `slips` (`vision`,`page`);--> statement-breakpoint
-- Every old count becomes that many slips, with no line: nothing recorded which.
WITH RECURSIVE `n`(`i`) AS (
	SELECT 1
	UNION ALL
	SELECT `i` + 1 FROM `n` WHERE `i` < (SELECT coalesce(max(`mistakes`), 0) FROM `reviews`)
)
INSERT INTO `slips` (`category_id`, `vision`, `page`, `line`, `date`, `created_at`)
SELECT `r`.`category_id`, `r`.`vision`, `r`.`page`, NULL, `r`.`date`, `r`.`created_at`
FROM `reviews` `r` JOIN `n` ON `n`.`i` <= `r`.`mistakes`
WHERE `r`.`mistakes` > 0
ORDER BY `r`.`id`, `n`.`i`;
--> statement-breakpoint
UPDATE `reviews` SET `mistakes` = 0 WHERE `mistakes` > 0;
